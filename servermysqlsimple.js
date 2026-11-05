const express = require('express');
const mysql = require('mysql2');
const bcrypt = require('bcryptjs');
const session = require('express-session');

const app = express();

app.use(express.urlencoded({ extended: true }));
app.use(express.static('.'));

app.use(session({
    secret: 'concert-guide-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: 1000 * 60 * 60
    }
}));

//Connect to the Concerts database
const connection = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: process.env.ROOTPASS,
    database: 'concerts',
    port: 3306
});

connection.connect((err) => {
    if (err) {
        console.log('Database connection error:', err);
        return;
    }

    console.log('Connected to Concerts database!');
});

//Register endpoint
app.post('/register', async (req, res) => {
    const { username, email, password } = req.body;

    try {
        const hashedPassword = await bcrypt.hash(password, 10);

        connection.execute(
            'INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)',
            [username, email, hashedPassword],
            (err) => {
                if (err) {
                    console.log(err);
                    return res.send('Registration failed. <a href="/register.html">Try again</a>');
                }

                res.send('Registration successful! <a href="/login.html">Login here</a>');
            }
        );
    } catch (error) {
        console.log(error);
        res.send('Registration error.');
    }
});

//Login endpoint
app.post('/login', (req, res) => {
    const { username, password } = req.body;

    connection.execute(
        'SELECT * FROM users WHERE username = ?',
        [username],
        async (err, rows) => {
            if (err) {
                console.log(err);
                return res.send('Login error.');
            }

            if (rows.length === 0) {
                return res.send('Incorrect username or password. <a href="/login.html">Try again</a>');
            }

            const match = await bcrypt.compare(password, rows[0].password_hash);

            if (match) {
                req.session.username = rows[0].username;

                req.session.save((err) => {
                    if (err) {
                        return res.send('Error saving session.');
                    }

                    res.redirect('/profile');
                });
            } else {
                res.send('Incorrect username or password. <a href="/login.html">Try again</a>');
            }
        }
    );
});

//Profile endpoint
app.get('/profile', (req, res) => {
    if (!req.session.username) {
        return res.redirect('/login.html');
    }

    const username = req.session.username.replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[char]);

    res.send(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>My Profile - Concert Guide</title>
            <link rel="stylesheet" href="/style.css">
        </head>
        <body>
            <div id="container">
                <header>
                    <h1>Jeanette's Concert Guide</h1>
                    <h2>My Profile</h2>
                </header>

                <div id="midcontain">
                    <aside>
                        <h2>Navigation</h2>
                        <a href="/index.html">Home</a><br>
                        <a href="/about.html">About</a><br>
                        <a href="/preparation.html">Preparing for a Concert</a><br>
                        <a href="/experiences.html">My Favorite Concert Experiences</a><br>
                        <a href="/profile">My Profile</a><br>
                        <a href="/logout">Logout</a><br>
                    </aside>

                    <main>
                        <h2>Welcome back, ${username}!</h2>
                        <p>You are successfully logged in to Concert Guide.</p>
                        <p>Username: <strong>${username}</strong></p>
                        <a href="/logout">Logout</a>
                    </main>
                </div>
            </div>
        </body>
        </html>
    `);
});

//Logout endpoint
app.get('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            return res.send('Error logging out.');
        }

        res.clearCookie('connect.sid');
        res.redirect('/login.html');
    });
});

//Start server
app.listen(3000, () => {
    console.log('Concert Guide running at http://localhost:3000');
});
