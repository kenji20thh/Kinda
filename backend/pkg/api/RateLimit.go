package backend

import (
	tools "SOCIAL-NETWORK/pkg"
	"math"
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"sync"
	"time"
)

// RateLimiter is a token bucket per client IP: each IP may make `burst`
// requests at once, then one more every `every`. Kept in memory only.
type RateLimiter struct {
	mu        sync.Mutex
	burst     float64
	every     time.Duration
	buckets   map[string]*bucket
	lastPrune time.Time
}

type bucket struct {
	tokens float64
	last   time.Time
}

func NewRateLimiter(burst int, every time.Duration) *RateLimiter {
	return &RateLimiter{
		burst:     float64(burst),
		every:     every,
		buckets:   make(map[string]*bucket),
		lastPrune: time.Now(),
	}
}

// Allow takes one token. When none is left it returns false
// and how long to wait for the next one.
func (l *RateLimiter) Allow(key string) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()

	now := time.Now()
	l.prune(now)

	b, ok := l.buckets[key]
	if !ok {
		b = &bucket{tokens: l.burst, last: now}
		l.buckets[key] = b
	}
	b.tokens = math.Min(l.burst, b.tokens+float64(now.Sub(b.last))/float64(l.every))
	b.last = now

	if b.tokens < 1 {
		return false, time.Duration((1 - b.tokens) * float64(l.every))
	}
	b.tokens--
	return true, 0
}

// Refund gives back a token taken by Allow.
func (l *RateLimiter) Refund(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if b, ok := l.buckets[key]; ok {
		b.tokens = math.Min(l.burst, b.tokens+1)
	}
}

// prune forgets IPs whose bucket has had time to refill completely,
// so the map does not grow forever. The caller holds the lock.
func (l *RateLimiter) prune(now time.Time) {
	full := time.Duration(l.burst) * l.every
	if now.Sub(l.lastPrune) < full {
		return
	}
	for key, b := range l.buckets {
		if now.Sub(b.last) >= full {
			delete(l.buckets, key)
		}
	}
	l.lastPrune = now
}

// clientIP uses the address of the connection. X-Forwarded-For is ignored
// on purpose: any client can send it and get a fresh limit each time.
func clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	// one IPv6 user usually controls a whole /64
	if addr, err := netip.ParseAddr(host); err == nil && addr.Is6() && !addr.Is4In6() {
		if prefix, err := addr.WithZone("").Prefix(64); err == nil {
			return prefix.String()
		}
	}
	return host
}

func sendTooManyRequests(w http.ResponseWriter, wait time.Duration) {
	w.Header().Set("Retry-After", strconv.Itoa(int(math.Ceil(wait.Seconds()))))
	tools.SendJSONError(w, "Too many attempts, try again later", http.StatusTooManyRequests)
}
