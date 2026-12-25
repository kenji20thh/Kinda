package sqlite

import (
	tools "SOCIAL-NETWORK/pkg"
	"database/sql"
	"fmt"
	"log"
	"strings"
)

// only the entities html.EscapeString produces, so that other text a user
// typed, such as "&copy;", is left alone
var unescaper = strings.NewReplacer(
	"&#39;", "'", "&#34;", `"`, "&lt;", "<", "&gt;", ">", "&amp;", "&",
)

// unescapeAll undoes every level of escaping: each save could add another
func unescapeAll(s string) string {
	for {
		next := unescaper.Replace(s)
		if next == s {
			return s
		}
		s = next
	}
}

// the columns that were written with html.EscapeString
var escapedColumns = map[string][]string{
	"users":          {"first_name", "last_name", "nickname", "email", "birthdate", "avatar", "about_me", "gender", "url"},
	"posts":          {"content"},
	"comments":       {"content"},
	"messages":       {"content"},
	"groups":         {"title", "description"},
	"events":         {"title", "description"},
	"group_messages": {"content"},
}

// unescapeStoredText runs once per database. user_version records that it ran,
// because running it again would change entities that users typed themselves.
func unescapeStoredText(dbPath string) error {
	db, err := sql.Open("sqlite3", dbPath)
	if err != nil {
		return err
	}
	defer db.Close()

	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var version int
	if err := tx.QueryRow(`PRAGMA user_version`).Scan(&version); err != nil {
		return err
	}
	if version >= 1 {
		return nil
	}

	for table, columns := range escapedColumns {
		for _, column := range columns {
			if err := unescapeColumn(tx, table, column); err != nil {
				return fmt.Errorf("%s.%s: %w", table, column, err)
			}
		}
	}

	if _, err := tx.Exec(`PRAGMA user_version = 1`); err != nil {
		return err
	}
	return tx.Commit()
}

func unescapeColumn(tx *sql.Tx, table, column string) error {
	// CAST keeps the driver from converting values such as dates
	rows, err := tx.Query(fmt.Sprintf(
		`SELECT rowid, CAST("%[2]s" AS TEXT) FROM "%[1]s" WHERE "%[2]s" LIKE '%%&%%'`, table, column))
	if err != nil {
		return err
	}
	defer rows.Close()

	changed := map[int64]string{}
	for rows.Next() {
		var id int64
		var value string
		if err := rows.Scan(&id, &value); err != nil {
			return err
		}
		raw := unescapeAll(value)
		// comments were escaped only if they contained HTML
		if table == "comments" && !tools.ContainsHTML(raw) {
			continue
		}
		if raw != value {
			changed[id] = raw
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	rows.Close()

	for id, value := range changed {
		// OR IGNORE: if the raw email, nickname or url is already taken by
		// another row, keep the old value instead of stopping the server
		res, err := tx.Exec(fmt.Sprintf(`UPDATE OR IGNORE "%s" SET "%s" = ? WHERE rowid = ?`, table, column), value, id)
		if err != nil {
			return err
		}
		if n, err := res.RowsAffected(); err != nil {
			return err
		} else if n == 0 {
			log.Printf("Left %s.%s of row %d escaped: the value is already taken", table, column, id)
		}
	}
	return nil
}
