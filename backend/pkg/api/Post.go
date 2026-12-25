package backend

import (
	tools "SOCIAL-NETWORK/pkg"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"
)

func (S *Server) CreatePostHandler(w http.ResponseWriter, r *http.Request) {
	banned, userID := S.ActionMiddleware(r, http.MethodPost, false, false)
	if banned {
		tools.SendJSONError(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	var post Post
	err := json.NewDecoder(r.Body).Decode(&post)
	if err != nil {
		http.Error(w, "Bad Request", http.StatusBadRequest)
		return
	}

	// an empty string means no image
	if post.Image != nil && *post.Image == "" {
		post.Image = nil
	}

	if strings.TrimSpace(post.Content) == "" && post.Image == nil {
		tools.SendJSONError(w, "Content cannot be empty", http.StatusBadRequest)
		return
	}

	if post.Privacy != "public" && post.Privacy != "almost-private" && post.Privacy != "private" {
		tools.SendJSONError(w, "Invalid privacy setting", http.StatusBadRequest)
		return
	}

	// only a file uploaded for posts, never a link to another site
	if post.Image != nil {
		trimmed := strings.TrimPrefix(*post.Image, "/")
		if !isUploadedFile("/"+trimmed, "/uploads/Posts/") {
			tools.SendJSONError(w, "Invalid image", http.StatusBadRequest)
			return
		}
		post.Image = &trimmed
	}

	// Insert into database
	res, err := S.db.Exec(`
        INSERT INTO posts (user_id, content, image, privacy)
        VALUES (?, ?, ?, ?)`,
		userID, post.Content, post.Image, post.Privacy,
	)

	if err != nil {
		fmt.Println("Error inserting post:", err)
		tools.SendJSONError(w, "Internal Server Error", http.StatusInternalServerError)
		return
	}

	lastID, err := res.LastInsertId()
	if err != nil {
		fmt.Println("Error getting last insert ID:", err)
		tools.SendJSONError(w, "Internal Server Error", http.StatusInternalServerError)
		return
	}
	post.ID = int(lastID)
	post.UserID = userID
	post.CreatedAt = time.Now().Format(time.RFC3339)

	if post.Privacy == "private" {
		for _, followerID := range post.SelectedFollowers {
			_, err = S.db.Exec(`
				INSERT INTO posts_private (post_id, user_id)
				VALUES (?, ?)`,
				post.ID, followerID,
			)
			if err != nil {
				fmt.Println("Error inserting follower:", err)
				tools.SendJSONError(w, "Internal Server Error", http.StatusInternalServerError)
				return
			}
		}
	}

	Post, err := S.GetPostFromID(post.ID, userID)
	if err != nil {
		tools.SendJSONError(w, "DB Error", http.StatusInternalServerError)
		return
	}

	S.PushNewPost(userID, map[string]interface{}{
		"post": Post,
	})

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(Post)
}

func (S *Server) GetAllPosts(targetedUserID, currentUserID int) ([]Post, error) {
	// The WHERE clause applies the rules of CheckPostPrivacy to the whole list at once,
	// so the feed costs one query. Keep the two in step.
	// Group posts are left out; a targetedUserID of 0 means every author.
	rows, err := S.db.Query(`
		SELECT
			p.id, p.content, p.image, p.created_at, p.privacy,
			u.id, u.first_name, u.last_name, u.nickname, u.avatar, u.is_private, u.url,
			(SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count
		FROM posts p
		JOIN users u ON p.user_id = u.id
		WHERE p.group_id IS NULL
			AND (?1 = 0 OR p.user_id = ?1)
			AND (
				p.user_id = ?2
				OR (
					-- a private profile or an almost-private post needs a follow
					(
						(NOT u.is_private AND p.privacy != 'almost-private')
						OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ?2 AND f.following_id = p.user_id)
					)
					AND (
						p.privacy IN ('public', 'almost-private')
						OR (p.privacy = 'private'
							AND EXISTS(SELECT 1 FROM posts_private pp WHERE pp.post_id = p.id AND pp.user_id = ?2))
					)
				)
			)
		ORDER BY p.id DESC
	`, targetedUserID, currentUserID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var posts []Post
	for rows.Next() {
		var post Post
		var authorID int
		var firstName, lastName, nickname, avatar, url sql.NullString
		var isPrivate bool
		if err := rows.Scan(
			&post.ID, &post.Content, &post.Image, &post.CreatedAt, &post.Privacy,
			&authorID, &firstName, &lastName, &nickname, &avatar, &isPrivate, &url, &post.Comments,
		); err != nil {
			return nil, err
		}
		post.Author = Author{
			Name:      firstName.String + " " + lastName.String,
			Username:  nickname.String,
			Avatar:    avatar.String,
			IsPrivate: isPrivate,
			Url:       url.String,
		}
		post.UserID = authorID
		posts = append(posts, post)
	}

	return posts, rows.Err()
}

func (S *Server) GetUserIdFromPostID(postID int) (int, error) {
	var userID int
	err := S.db.QueryRow("SELECT user_id FROM posts WHERE id = ?", postID).Scan(&userID)
	if err != nil {
		return 0, err
	}
	return userID, nil
}

func (S *Server) GetPostsHandler(w http.ResponseWriter, r *http.Request) {
	banned, userID := S.ActionMiddleware(r, http.MethodGet, true, false)
	if banned {
		tools.SendJSONError(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	var allPosts []Post
	posts, err := S.GetAllPosts(0, userID)
	if err != nil {
		fmt.Println("GetPostsHandler GetUserPosts error : ", err)
		tools.SendJSONError(w, "DB Error", http.StatusInternalServerError)
		return
	}
	allPosts = append(allPosts, posts...)

	json.NewEncoder(w).Encode(map[string]interface{}{
		"posts": allPosts,
		"user": map[string]interface{}{
			"userID": userID,
		},
	})
}

func (S *Server) UserAllowedToSeePost(userID int, postID int) (bool, error) {
	query := "SELECT id FROM posts_private WHERE post_id = ? AND user_id = ?"

	var id int
	err := S.db.QueryRow(query, postID, userID).Scan(&id)
	if err != nil {
		if err == sql.ErrNoRows {
			return false, nil
		}

		return false, err
	}
	return true, nil
}

func (S *Server) GetPostFromID(postID int, currentUserID int) (Post, error) {
	row := S.db.QueryRow(`
	SELECT 
		p.id, p.content, p.image, p.created_at, p.privacy, p.group_id,
		u.id, u.first_name, u.last_name, u.nickname, u.avatar, u.is_private,
		(SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) as comment_count
	FROM posts p
	JOIN users u ON p.user_id = u.id
	WHERE p.id = ?
`, postID)

	var post Post
	var authorID int
	var firstName, lastName, nickname, avatar sql.NullString
	var isPrivate bool
	var groupID sql.NullInt64

	err := row.Scan(
		&post.ID, &post.Content, &post.Image, &post.CreatedAt, &post.Privacy, &groupID,
		&authorID, &firstName, &lastName, &nickname, &avatar, &isPrivate,
		&post.Comments,
	)
	if err != nil {
		if err == sql.ErrNoRows {
			return Post{}, nil // post not found
		}
		return Post{}, err
	}

	if groupID.Valid {
		post.GroupID = int(groupID.Int64)
	}

	// privacy check
	if post.Privacy == "almost-private" && authorID != currentUserID {
		isFollowing, err := S.IsFollowing(currentUserID, "", authorID)
		if err != nil {
			return Post{}, err
		}
		if !isFollowing {
			return Post{}, nil
		}
	} else if post.Privacy == "private" {
		UserAllowed, err := S.UserAllowedToSeePost(currentUserID, post.ID)
		if err != nil {
			return Post{}, err
		}
		if authorID != currentUserID && !UserAllowed {
			return Post{}, nil
		}
	}

	// convert NullString
	post.Author = Author{
		Name:      firstName.String + " " + lastName.String,
		Username:  nickname.String,
		Avatar:    avatar.String,
		IsPrivate: isPrivate,
	}
	post.UserID = authorID
	post.Comments = 0

	return post, nil

}
