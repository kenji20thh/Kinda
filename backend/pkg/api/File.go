package backend

import (
	tools "SOCIAL-NETWORK/pkg"
	"bytes"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"

	"github.com/twinj/uuid"
)

func (S *Server) UploadFileHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		tools.SendJSONError(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	// checked before the body is read
	limit := S.anonUploadLimit
	if _, _, err := S.CheckSession(r); err == nil {
		limit = S.userUploadLimit
	}
	if ok, wait := limit.Allow(clientIP(r)); !ok {
		sendTooManyRequests(w, wait)
		return
	}

	// limit size to 5MB
	const maxUploadSize = 5 << 20
	r.Body = http.MaxBytesReader(w, r.Body, maxUploadSize)

	// type decides: avatar / post / message / comment / avatar-change
	uploadType := r.FormValue("type")
	if uploadType == "" {
		tools.SendJSONError(w, "Missing upload type", http.StatusBadRequest)
		return
	}

	if uploadType != "avatar" {
		_, _, err := S.CheckSession(r)
		if err != nil {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
	}

	// all forms will send the file in same key
	file, _, err := r.FormFile("file")
	if err != nil {
		tools.SendJSONError(w, "Cannot read file", http.StatusBadRequest)
		return
	}
	defer file.Close()

	// detect MIME
	buf := make([]byte, 512)
	n, _ := file.Read(buf)
	if n == 0 {
		tools.SendJSONError(w, "Empty file", http.StatusBadRequest)
		return
	}

	contentType := http.DetectContentType(buf[:n])
	allowed := map[string]string{
		"image/jpeg": ".jpg",
		"image/png":  ".png",
		"image/gif":  ".gif",
		"image/webp": ".webp",
	}

	ext, ok := allowed[contentType]
	if !ok {
		tools.SendJSONError(w, "Unsupported file type", http.StatusUnsupportedMediaType)
		return
	}

	// decide folder based on upload type
	var folder string
	switch uploadType {
	case "avatar":
		folder = "uploads/Avatars/"
	case "post":
		folder = "uploads/Posts/"
	case "message":
		folder = "uploads/Messages/"
	case "comment":
		folder = "uploads/Comments/"
	default:
		tools.SendJSONError(w, "Unknown upload type", http.StatusBadRequest)
		return
	}

	// unify name creation
	filePath := folder + uuid.NewV4().String() + ext

	// merge buffered+rest
	reader := io.MultiReader(bytes.NewReader(buf[:n]), file)

	out, err := os.Create(filePath)
	if err != nil {
		fmt.Println("Error creating file:", err)
		tools.SendJSONError(w, "Cannot save file", http.StatusInternalServerError)
		return
	}
	defer out.Close()

	if _, err := io.Copy(out, reader); err != nil {
		tools.SendJSONError(w, "Failed to save file", http.StatusInternalServerError)
		return
	}

	// return JSON name depending on upload type
	respKey := map[string]string{
		"avatar":  "avatarUrl",
		"post":    "postUrl",
		"message": "messageImageUrl",
		"comment": "commentImageUrl",
	}[uploadType]

	w.Header().Set("Content-Type", "application/json")
	w.Write([]byte(fmt.Sprintf(`{"%s": "/%s"}`, respKey, filePath)))
}

// AvatarHandler serves the default avatar and the files in uploads/Avatars.
func (S *Server) AvatarHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		tools.SendJSONError(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	filePath := "uploads/default.jpg"
	if r.URL.Path != "/"+filePath {
		name := strings.TrimPrefix(r.URL.Path, "/uploads/Avatars/")
		// a plain file name only: no listing, no sub-folders, no traversal
		if name == "" || name == "." || name == ".." || strings.ContainsAny(name, `/\`) {
			http.NotFound(w, r)
			return
		}
		filePath = "uploads/Avatars/" + name
	}

	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeFile(w, r, filePath)
}

func (S *Server) ProtectedFileHandler(w http.ResponseWriter, r *http.Request) {
	banned, userID := S.ActionMiddleware(r, http.MethodGet, true, false)
	if banned {
		tools.SendJSONError(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	// api/file?filetype=...&path=uploads/...

	filetype := r.URL.Query().Get("filetype")
	if filetype == "" {
		tools.SendJSONError(w, "Missing file type", http.StatusBadRequest)
		return
	}

	filePath := r.URL.Query().Get("path")
	if filePath == "" {
		tools.SendJSONError(w, "Missing file path", http.StatusBadRequest)
		return
	}
	if strings.Contains(filePath, "..") || strings.Contains(filePath, `\`) || path.Clean(filePath) != filePath {
		tools.SendJSONError(w, "Invalid path", http.StatusBadRequest)
		return
	}

	if !strings.HasPrefix(filePath, "uploads/") {
		tools.SendJSONError(w, "Invalid path", http.StatusBadRequest)
		return
	}

	authorized, err := S.IsFileAccessAuthorized(userID, filetype, filePath)
	if err != nil {
		tools.SendJSONError(w, "Internal Server Error", http.StatusInternalServerError)
		return
	}

	if !authorized {
		tools.SendJSONError(w, "Unauthorized access to file", http.StatusUnauthorized)
		return
	}

	http.ServeFile(w, r, filePath)
}

func (S *Server) IsFileAccessAuthorized(userID int, filetype, filePath string) (bool, error) {
	switch filetype {
	case "avatar":
		return S.isAvatarFileAccessible(userID, filePath)
	case "message":
		return S.isMessageFileAccessible(userID, filePath)
	case "post":
		fmt.Println("Post file access check")
		return S.isPostFileAccessible(userID, filePath)
	case "comment":
		return S.isCommentFileAccessible(userID, filePath)
	default:
		return false, fmt.Errorf("unknown file type")
	}
}

func (S *Server) isAvatarFileAccessible(userID int, filePath string) (bool, error) {
	var avatarPath string
	err := S.db.QueryRow("SELECT avatar FROM users WHERE id = ?", userID).Scan(&avatarPath)
	if err != nil {
		return false, err
	}
	return avatarPath == filePath, nil
}

func (S *Server) isMessageFileAccessible(userID int, filePath string) (bool, error) {
	var count int
	err := S.db.QueryRow(`
		SELECT COUNT(*) FROM messages
		WHERE image = ? AND (sender_id = ? OR receiver_id = ?)
	`, "/"+filePath, userID, userID).Scan(&count)
	if err != nil {
		return false, err
	}
	return count > 0, nil
}

func (S *Server) isPostFileAccessible(userID int, filePath string) (bool, error) {
	if !strings.HasPrefix(filePath, "uploads/Posts/") {
		return false, nil
	}

	// post images are stored without the leading slash, accept both forms.
	// The oldest post owns the image: reusing its path in a newer post grants nothing.
	var postID int
	err := S.db.QueryRow(`
		SELECT id FROM posts
		WHERE image IN (?, ?)
		ORDER BY id LIMIT 1
	`, filePath, "/"+filePath).Scan(&postID)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}

	return S.CheckPostPrivacy(postID, userID)
}

func (S *Server) isCommentFileAccessible(userID int, filePath string) (bool, error) {
	var PostID, AuthorCommentID int
	err := S.db.QueryRow(`
		SELECT post_id, user_id FROM comments
		WHERE image = ?
	`, "/"+filePath).Scan(&PostID, &AuthorCommentID)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if AuthorCommentID == userID {
		return true, nil
	}
	return S.CheckPostPrivacy(PostID, userID)
}

// CheckPostPrivacy reports whether a user may see a post, and so its image and comments.
func (S *Server) CheckPostPrivacy(postID, currentUserID int) (bool, error) {
	var authorID int
	var privacy string
	var groupID sql.NullInt64
	var privateProfile bool
	err := S.db.QueryRow(`
		SELECT p.user_id, p.privacy, p.group_id, u.is_private
		FROM posts p
		JOIN users u ON u.id = p.user_id
		WHERE p.id = ?
	`, postID).Scan(&authorID, &privacy, &groupID, &privateProfile)
	if err != nil {
		return false, err
	}

	// group posts are for members only, whatever their privacy column says
	if groupID.Valid {
		var isMember bool
		err := S.db.QueryRow(`SELECT EXISTS(SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?)`, groupID.Int64, currentUserID).Scan(&isMember)
		return isMember, err
	}

	if authorID == currentUserID {
		return true, nil
	}

	// a private profile shows nothing to non-followers
	if privateProfile || privacy == "almost-private" {
		isFollowing, err := S.IsFollowing(currentUserID, "", authorID)
		if err != nil || !isFollowing {
			return false, err
		}
	}

	switch privacy {
	case "public", "almost-private":
		return true, nil
	case "private":
		return S.UserAllowedToSeePost(currentUserID, postID)
	}
	return false, nil
}

// isUploadedFile reports whether url names an image that exists directly in dir,
// for example "/uploads/Messages/".
func isUploadedFile(url, dir string) bool {
	name, found := strings.CutPrefix(url, dir)
	if !found || name == "" || strings.ContainsAny(name, `/\`) {
		return false
	}
	switch strings.ToLower(filepath.Ext(name)) {
	case ".jpg", ".jpeg", ".png", ".gif", ".webp":
	default:
		return false
	}
	info, err := os.Stat("." + url)
	return err == nil && info.Mode().IsRegular()
}
