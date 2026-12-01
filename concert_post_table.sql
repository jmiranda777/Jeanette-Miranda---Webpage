USE concerts;

-- This table stores posts created by registered users.
-- username must match the username stored in the existing users table.
CREATE TABLE IF NOT EXISTS concert_posts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(255) NOT NULL,
    artist VARCHAR(255) NOT NULL,
    venue VARCHAR(255),
    concert_date DATE,
    city VARCHAR(255),
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
