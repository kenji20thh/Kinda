package backend

import (
	tools "SOCIAL-NETWORK/pkg"
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"os"
	"strconv"
	"strings"
)

func (S *Server) ProfileHandler(w http.ResponseWriter, r *http.Request) {
	banned, currentUser := S.ActionMiddleware(r, http.MethodGet, true, false)
	if banned {
		tools.SendJSONError(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	url := strings.TrimPrefix(r.URL.Path, "/api/profile/")
	if url == "" {
		tools.SendJSONError(w, "url required", http.StatusBadRequest)
		return
	}

	targetedUserID, err := S.GetUserIdFromUrl(url)
	if err != nil {
		tools.SendJSONError(w, "user not found", http.StatusNotFound)
		return
	}

	user, err := S.GetUserData("", targetedUserID)
	if err != nil {
		tools.SendJSONError(w, "user not found", http.StatusNotFound)
		return
	}

	// email and date of birth are only for the owner of the profile
	if targetedUserID != currentUser {
		user.Email = ""
		user.DateOfBirth = ""
	}

	posts, err := S.GetAllPosts(targetedUserID, currentUser)
	if err != nil {
		fmt.Println(err)
		tools.SendJSONError(w, "error getting posts", http.StatusInternalServerError)
		return
	}

	isFollowing, err := S.IsFollowing(currentUser, user.Url, targetedUserID)
	if err != nil {
		fmt.Println("Failed to check following status:", err)
		tools.SendJSONError(w, "Internal Server Error", http.StatusInternalServerError)
		return
	}

	IsFollower, err := S.IsFollower(currentUser, user.Url, targetedUserID)
	if err != nil {
		fmt.Println("Failed to check follower status:", err)
		tools.SendJSONError(w, "Internal Server Error", http.StatusInternalServerError)
		return
	}

	if !isFollowing && user.IsPrivate {
		user.FollowRequestStatus, err = S.GetFollowRequestStatus(r, user.Url)
		if err != nil {
			if err.Error() == "sql: no rows in result set" {
				user.FollowRequestStatus = "none"
			} else {
				fmt.Println("Failed to get follow request status:", err)
				tools.SendJSONError(w, "Internal Server Error", http.StatusInternalServerError)
				return
			}
		}
	}

	if IsFollower && !isFollowing && user.IsPrivate {
		user.FollowRequestStatus = "follow-back"
	}

	//user.ID = ""

	resp := map[string]interface{}{
		"posts":       posts,
		"user":        user,
		"followers":   user.FollowersCount,
		"following":   user.FollowingCount,
		"isfollowing": isFollowing,
		"isfollower":  IsFollower,
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(resp)
}

func (S *Server) UpdateUserHandler(w http.ResponseWriter, r *http.Request) {
	banned, userID := S.ActionMiddleware(r, http.MethodPut, true, false)
	if banned {
		tools.SendJSONError(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	// the outer IsPrivate is a pointer, to tell a missing value from false
	var input struct {
		UserData
		IsPrivate *bool `json:"isPrivate"`
	}
	if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
		tools.SendJSONError(w, "Bad Request", http.StatusBadRequest)
		return
	}

	user := input.UserData
	id, _ := strconv.Atoi(user.ID)

	if id != userID {
		S.ActionMiddleware(r, http.MethodPut, true, true)
		tools.SendJSONError(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	// same rules as registration, checked before anything is changed
	user.Email = strings.ToLower(strings.TrimSpace(user.Email))
	user.FirstName = strings.TrimSpace(user.FirstName)
	user.LastName = strings.TrimSpace(user.LastName)
	user.AboutMe = strings.TrimSpace(user.AboutMe)
	user.Age = tools.GetAge(user.DateOfBirth)

	invalid := ""
	switch {
	case !tools.IsValidEmail(user.Email):
		invalid = "Invalid email"
	// names come back from the database HTML-escaped, so measure the real text
	case !tools.IsValidTextLength(html.UnescapeString(user.FirstName), 3, 15):
		invalid = "First name must be 3 to 15 characters"
	case !tools.IsValidTextLength(html.UnescapeString(user.LastName), 3, 15):
		invalid = "Last name must be 3 to 15 characters"
	case !tools.IsValidAge(user.Age):
		invalid = "Invalid date of birth"
	case !tools.AvatarFiles(user.Avatar):
		invalid = "Invalid avatar"
	case input.IsPrivate == nil:
		invalid = "isPrivate is required"
	}
	if invalid != "" {
		tools.SendJSONError(w, invalid, http.StatusBadRequest)
		return
	}
	user.IsPrivate = *input.IsPrivate

	// same nickname rule as registration. An unchanged older nickname is
	// accepted, so that its owner can still save the rest of the profile
	user.Nickname = strings.TrimSpace(user.Nickname)
	if user.Nickname != "" && !tools.IsValidNickname(user.Nickname) {
		var current string
		if err := S.db.QueryRow(`SELECT COALESCE(nickname, '') FROM users WHERE id = ?`, id).Scan(&current); err != nil || !strings.EqualFold(current, user.Nickname) {
			tools.SendJSONError(w, "Nickname can only contain letters, numbers and _", http.StatusBadRequest)
			return
		}
	}

	// accept only the default, an uploaded avatar, or the current one
	if user.Avatar != "/uploads/default.jpg" &&
		!isUploadedFile(user.Avatar, "/uploads/Avatars/") {
		var current string
		if err := S.db.QueryRow(`SELECT avatar FROM users WHERE id = ?`, id).Scan(&current); err != nil || current != user.Avatar {
			tools.SendJSONError(w, "Invalid avatar", http.StatusBadRequest)
			return
		}
	}

	// the email and nickname must not belong to someone else. This runs before
	// the old avatar is deleted, so a refused update loses nothing
	var taken int
	var currentUrl string
	if err := S.db.QueryRow(`SELECT COUNT(*) FROM users WHERE id != ? AND (email = ? OR nickname = ? OR url = ?)`,
		id, user.Email, strings.ToLower(user.Nickname), user.Nickname).Scan(&taken); err != nil {
		tools.SendJSONError(w, "Internal Server Error", http.StatusInternalServerError)
		return
	}
	if taken > 0 {
		tools.SendJSONError(w, "Email or nickname already in use", http.StatusConflict)
		return
	}
	if err := S.db.QueryRow(`SELECT url FROM users WHERE id = ?`, id).Scan(&currentUrl); err != nil {
		tools.SendJSONError(w, "Internal Server Error", http.StatusInternalServerError)
		return
	}

	err := S.RemoveOldAvatar(id, user.Avatar)
	if err != nil {
		tools.SendJSONError(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	// the client cannot choose the profile URL
	user.Url = currentUrl
	if user.Nickname != "" {
		user.Url = user.Nickname
	}
	// stored in lowercase, as at registration, because login lowercases its input
	user.Nickname = strings.ToLower(user.Nickname)
	_, err = S.db.ExecContext(r.Context(), `
        UPDATE users
        SET first_name = ?, last_name = ?, nickname = NULLIF(?, ''), email = ?, birthdate = ?, avatar = ?, about_me = ?, is_private = ?, url = ?, age = ?
		WHERE id = ?
	`, html.EscapeString(user.FirstName), html.EscapeString(user.LastName), html.EscapeString(user.Nickname), html.EscapeString(user.Email), html.EscapeString(user.DateOfBirth), user.Avatar, html.EscapeString(user.AboutMe), user.IsPrivate, html.EscapeString(user.Url), user.Age, userID,
	)
	if err != nil {
		tools.SendJSONError(w, "Failed to update user", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"user":    user,
	})
}
func (S *Server) UserFound(user User) (error, bool) {
	user = refactorUserData(user)
	var exists int
	var query string
	var args []interface{}

	if user.Nickname != "" {
		// Check both email and nickname if nickname is provided
		query = "SELECT COUNT(*) FROM users WHERE email = ? OR nickname = ?"
		args = []interface{}{user.Email, user.Nickname}
	} else {
		// Only check email if nickname is empty (we allow multiple NULL nicknames)
		query = "SELECT COUNT(*) FROM users WHERE email = ?"
		args = []interface{}{user.Email}
	}

	err := S.db.QueryRow(query, args...).Scan(&exists)
	if err != nil {
		return err, false
	}
	if exists > 0 {
		return nil, true
	}
	return nil, false
}

func (S *Server) RemoveOldAvatar(userID int, newAvatar string) error {
	// Get the avatar filename from the database
	var oldAvatar string
	err := S.db.QueryRow(`SELECT avatar FROM users WHERE id = ?`, userID).Scan(&oldAvatar)
	if err != nil {
		return err
	}

	// delete nothing but an uploaded avatar: never an arbitrary path
	if oldAvatar == newAvatar || !isUploadedFile(oldAvatar, "/uploads/Avatars/") {
		return nil
	}

	// keep the file if another user's profile points to it
	var others int
	if err := S.db.QueryRow(`SELECT COUNT(*) FROM users WHERE avatar = ? AND id != ?`, oldAvatar, userID).Scan(&others); err != nil {
		return err
	}
	if others > 0 {
		return nil
	}

	if err := os.Remove("." + oldAvatar); err != nil && !os.IsNotExist(err) {
		return err
	}
	return nil
}

func (S *Server) GetUserIdFromUrl(url string) (int, error) {
	var userID int
	err := S.db.QueryRow(`SELECT id FROM users WHERE url = ?`, url).Scan(&userID)
	if err != nil {
		return 0, err
	}
	return userID, nil
}
