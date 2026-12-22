package backend

import (
	tools "SOCIAL-NETWORK/pkg"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	"github.com/twinj/uuid"
)

type Client struct {
	ID        string           `json:"id"`
	Conn      *websocket.Conn  `json:"-"`
	Send      chan interface{} `json:"-"`
	UserID    int              `json:"user_id"`
	SessionID string           `json:"session_id"`

	// done is closed to stop the connection. Send is never closed,
	// so a late sender can never panic.
	done      chan struct{}
	closeOnce sync.Once
}

const (
	writeWait      = 10 * time.Second
	pongWait       = 60 * time.Second
	pingPeriod     = 54 * time.Second // must be shorter than pongWait
	maxMessageSize = 4096
	sendBufferSize = 64
)

// Close stops the connection. It is safe to call many times, from any goroutine.
func (c *Client) Close() {
	c.closeOnce.Do(func() {
		close(c.done)
		c.Conn.Close()
	})
}

// send queues a message without ever blocking. A client too slow to keep up is disconnected.
func (c *Client) send(msg interface{}) {
	select {
	case <-c.done:
	case c.Send <- msg:
	default:
		c.Close()
	}
}

// addClient registers a connection and reports whether it is the user's first one.
func (S *Server) addClient(c *Client) bool {
	S.Lock()
	defer S.Unlock()
	S.Users[c.UserID] = append(S.Users[c.UserID], c)
	return len(S.Users[c.UserID]) == 1
}

// removeClient unregisters a connection and reports whether it was the user's last one.
func (S *Server) removeClient(c *Client) bool {
	S.Lock()
	defer S.Unlock()
	conns := S.Users[c.UserID]
	for i, other := range conns {
		if other == c {
			conns = append(conns[:i:i], conns[i+1:]...) // new slice, old copies stay valid
			if len(conns) == 0 {
				delete(S.Users, c.UserID)
				return true
			}
			S.Users[c.UserID] = conns
			break
		}
	}
	return false
}

func (S *Server) WebSocketHandler(w http.ResponseWriter, r *http.Request) {
	banned, _ := S.ActionMiddleware(r, http.MethodGet, true, false)
	if banned {
		tools.SendJSONError(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	userID, SessionID, _ := S.CheckSession(r)

	conn, err := S.upgrader.Upgrade(w, r, nil)
	if err != nil {
		tools.SendJSONError(w, err.Error(), http.StatusInternalServerError)
		return
	}

	client := &Client{
		ID:        uuid.NewV4().String(),
		Conn:      conn,
		UserID:    userID,
		SessionID: SessionID,
		Send:      make(chan interface{}, sendBufferSize),
		done:      make(chan struct{}),
	}

	// start writer
	go S.StartWriter(client)

	// start reader
	// register, and announce the user if this is their first connection.
	// presence keeps "online" and "offline" announcements in order.
	S.presence.Lock()
	if S.addClient(client) {
		S.BroadcastOnlineStatus(userID, "online")
	}
	S.presence.Unlock()

	// start reader
	go S.StartReader(client)
}

func (S *Server) StartReader(client *Client) {
	defer func() {
		client.Close() // also stops the writer

		S.presence.Lock()
		defer S.presence.Unlock()
		if S.removeClient(client) {
			S.BroadcastOnlineStatus(client.UserID, "offline")
		}
	}()

	client.Conn.SetReadLimit(maxMessageSize)
	client.Conn.SetReadDeadline(time.Now().Add(pongWait))
	client.Conn.SetPongHandler(func(string) error {
		return client.Conn.SetReadDeadline(time.Now().Add(pongWait))
	})

	for {
		var msg map[string]interface{}
		if err := client.Conn.ReadJSON(&msg); err != nil {
			return
		}
		// unified channel switch
		switch msg["channel"] {
		}

	}
}

func (S *Server) StartWriter(c *Client) {
	ticker := time.NewTicker(pingPeriod)
	defer func() {
		ticker.Stop()
		c.Close()
	}()

	for {
		select {
		case <-c.done:
			return
		case msg := <-c.Send:
			c.Conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.Conn.WriteJSON(msg); err != nil {
				fmt.Println("Error writing to client:", err)
				return
			}
		case <-ticker.C:
			c.Conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.Conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

func (S *Server) PushNotification(notifType string, userID int, notif interface{}) {
	for _, Session := range S.GetConnections(userID) {
		//fmt.Println("Sending notification to user", userID)
		// fmt.Println("Notification:", notif)
		Session.send(map[string]interface{}{
			"channel": "notifications" + notifType,

			"to":      userID,
			"payload": notif,
		})
	}
}

func (S *Server) PushMessage(SessionID string, userID int, msg interface{}) {
	for _, Session := range S.GetConnections(userID) {
		if Session.SessionID != SessionID {
			Session.send(map[string]interface{}{
				"channel": "chat",
				"payload": msg,
			})
		}
	}
}

func (S *Server) GetConnections(userID int) []*Client {
	S.RLock()
	defer S.RUnlock()
	// fmt.Println("Getting connections for user", userID)
	// fmt.Println("Connections:", S.Users[userID])
	return append([]*Client(nil), S.Users[userID]...)
}

func (S *Server) BroadcastOnlineStatus(userID int, status string) {
	UsersOnline := S.GetUsersStatus() // takes and releases the lock itself

	for _, ID := range UsersOnline["online"] {
		if ID == userID {
			continue
		}
		chatID := S.GetChatID(userID, ID)
		for _, Session := range S.GetConnections(ID) {
			Session.send(map[string]interface{}{
				"channel": "status",
				"user":    chatID,
				"status":  status == "online",
			})
		}
	}
}

func (S *Server) GetUsersStatus() map[string][]int {
	S.RLock()
	defer S.RUnlock()

	usersOnlineStatus := make(map[string][]int)
	for userID, connections := range S.Users {
		if len(connections) > 0 {
			usersOnlineStatus["online"] = append(usersOnlineStatus["online"], userID)
		} else {
			usersOnlineStatus["offline"] = append(usersOnlineStatus["offline"], userID)
		}
	}
	return usersOnlineStatus
}

func (S *Server) PushNewChat(userID int, message map[string]interface{}) {
	for _, Session := range S.GetConnections(userID) {
		Session.send(map[string]interface{}{
			"channel": "new-chat",
			"payload": message,
		})
	}
}

func (S *Server) PushNewPost(userID int, message map[string]interface{}) {
	for _, Session := range S.GetConnections(userID) {
		Session.send(map[string]interface{}{
			"channel": "new-post",
			"payload": message,
		})
	}
}
