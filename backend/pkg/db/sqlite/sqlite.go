package sqlite

import (
	"database/sql"
	"fmt"
	"log"
	"net/url"
	"path/filepath"

	_ "github.com/mattn/go-sqlite3"

	"github.com/golang-migrate/migrate/v4"
	_ "github.com/golang-migrate/migrate/v4/database/sqlite3"
	_ "github.com/golang-migrate/migrate/v4/source/file"
)

// ConnectAndMigrate opens a SQLite connection and applies migrations
func ConnectAndMigrate(dbPath string, migrationsDir string) *sql.DB {
	// Get absolute path of migrations folder
	absMigrations, err := filepath.Abs(migrationsDir)
	if err != nil {
		log.Fatalf("Error getting migrations path: %v", err)
	}

	// Convert path to URL format (works on Windows and Linux)
	u := url.URL{
		Scheme: "file",
		Path:   filepath.ToSlash(absMigrations), // convert backslashes to forward slashes
	}
	migrationsPath := u.String()

	// Database URL for golang-migrate
	dbURL := fmt.Sprintf("sqlite3://%s", dbPath)

	// Initialize migrate instance
	m, err := migrate.New(migrationsPath, dbURL)
	if err != nil {
		// Note: this can fail if migration files are missing or invalid
		log.Fatalf("Error initializing migrate: %v", err)
	}

	// Apply all up migrations (ignore if there are no new changes)
	if err := m.Up(); err != nil && err != migrate.ErrNoChange {
		log.Fatalf("Error applying migrations: %v", err)
	}

	log.Println("Migrations applied successfully or already up-to-date")

	// remove rows left behind while foreign keys were off
	if err := deleteOrphans(dbPath); err != nil {
		log.Fatalf("Error removing orphaned rows: %v", err)
	}

	// decode text that older versions saved HTML-escaped (runs once)
	if err := unescapeStoredText(dbPath); err != nil {
		log.Fatalf("Error unescaping stored text: %v", err)
	}

	// set in the connection string so that every connection in the pool gets them
	db, err := sql.Open("sqlite3", dbPath+"?_foreign_keys=on&_journal_mode=WAL")
	if err != nil {
		log.Fatalf("Error opening database: %v", err)
	}
	if err := db.Ping(); err != nil {
		log.Fatalf("Error pinging database: %v", err)
	}
	return db
}

// deleteOrphans deletes every row whose foreign key points to a missing row.
// It uses its own connection with foreign keys off, and repeats because a
// deleted row can leave orphans of its own.
func deleteOrphans(dbPath string) error {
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

	for {
		rows, err := tx.Query(`SELECT DISTINCT "table", rowid FROM pragma_foreign_key_check`)
		if err != nil {
			return err
		}
		type orphan struct {
			table string
			rowid int64
		}
		var orphans []orphan
		for rows.Next() {
			var o orphan
			if err := rows.Scan(&o.table, &o.rowid); err != nil {
				rows.Close()
				return err
			}
			orphans = append(orphans, o)
		}
		if err := rows.Err(); err != nil {
			return err
		}
		rows.Close()

		if len(orphans) == 0 {
			return tx.Commit()
		}
		// table names come from the database schema, not from users
		for _, o := range orphans {
			if _, err := tx.Exec(fmt.Sprintf(`DELETE FROM "%s" WHERE rowid = ?`, o.table), o.rowid); err != nil {
				return err
			}
			log.Printf("Removed orphaned row %d from %s", o.rowid, o.table)
		}
	}
}
