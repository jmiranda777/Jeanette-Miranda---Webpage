const express = require('express');
const mysql = require('mysql2');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const path = require('path');

const app = express();
const PORT = 3000;

app.use(express.urlencoded({ extended: true }));
app.use(session({
    secret: process.env.SESSION_SECRET || 'concert-guide-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 1000 * 60 * 60
    }
}));

//Connect to the Concerts database
const connection = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: "0622",
    database: 'concerts',
    port: 3306,
    dateStrings: true
});
const db = connection.promise();

connection.connect((err) => {
    if (err) {
        console.log('Database connection error:', err);
        return;
    }

    console.log('Connected to Concerts database!');
});

function requireLogin(req, res, next) {
    if (!req.session.username) {
        return res.redirect('/login.html');
    }
    next();
}

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;', '<': '&lt:', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
}

function pageStart(title, username) {
    return `<!DOCTYPE html>
    <html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHTML(title)} - Concert Guide</title><link rel="stylesheet" href="/style.css"></head>
    <body><div id="container"><header><h1>Jeanette's Concert Guide</h1><h2>${escapeHTML(title)}</h2></header>
    <div id="midcontain"><aside><h2>Navigation</h2>
    <a href="/index.html">Home</a><br><a href="/about.html">About</a><br>
    <a href="/preparation.html">Preparing for a Concert</a><br>
    <a href="/experiences.html">Concert Experiences</a><br>
    <a href="/community-experiences.html">Community Experiences</a><br>
    <a href="/create-post.html">Create a Post</a><br><a href="/profile">My Profile</a><br>
    <a href="/logout">Logout (${escapeHTML(username)})</a></aside><main>`;
}

function pageEnd() {
    return '</main></div></div></body></html>';
}

//Register endpoint
app.post('/register', async (req, res) => {
    const { username, email, password } = req.body;
    if (typeof username !== 'string' || typeof email !== 'string' || typeof password !== 'string' || !username.trim() || !email.trim() || password.length < 8) {
        return res.status(400).send('All fields are required and password must be at least 8 characters. <a href="/register.html">Try again</a>');
    }

    try {
        const hashedPassword = await bcrypt.hash(password, 10);

        await db.execute(
            'INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)',
            [username.trim(), email.trim(), hashedPassword]
        );
        res.send('Registration successful! <a href="/login.html">Login here</a>');
    } catch (error) {
        console.log(error);
        res.status(400).send('Registration failed. The username or email may already be in use. <a href="/register.html">Try again</a>');
    }
});

//Login
app.post('/login', async (req, res) => {
    const { username, password } = req.body;
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
        return res.status(400).send('Username and password are required. <a href="/login.html">Try again</a>');
    }
    const cleanUsername = username.trim();

    try {
        const [rows] = await db.execute('SELECT * FROM users WHERE username = ?', [cleanUsername]);
        if (rows.length === 0 || !rows[0].password_hash) {
            return res.send('Incorrect username or password. <a href="/login.html">Try again</a>');
        }
        const match = await bcrypt.compare(password, rows[0].password_hash);
        if (!match) {
            return res.send('Incorrect username or password. <a href="/login.html">Try again</a>');
        }
        req.session.username = rows[0].username;
        req.session.save((err) => {
            if (err) return res.status(500).send('Error saving session.');
            res.redirect('/profile');
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Login error.');
    }
});

//My Concert Experiences endpoint
app.get('/experiences.html', requireLogin, (req, res) => {
    res.sendFile(path.join(__dirname, 'experiences.html'));
});

//Community Experiences endpoint
app.get('/community-experiences.html', requireLogin, async (req, res) => {
    try {
        const [posts] = await db.execute(
            'SELECT id, username, artist, venue, concert_date, city, description FROM concert_posts ORDER BY id DESC'
        );

        let html = pageStart('Community Concert Experiences', req.session.username);

        html += '<h2>Community Concert Experiences</h2>';
        html += '<p>Share and explore concert memories.</p>';
        html += '<p><a href="/create-post.html">Create a Concert Post</a></p>';

        if (posts.length === 0) html += '<p>No concert posts yet. Be the first to share!</p>';

        for (const post of posts) {
            html += `<article class="post-card">
                <h2>${escapeHTML(post.artist)}</h2>
                <p>Venue: ${escapeHTML(post.venue || 'Not provided')}</p>
                <p>Date: ${escapeHTML(post.concert_date || 'Not provided')}</p>
                <p>City: ${escapeHTML(post.city || 'Not provided')}</p>
                <p>${escapeHTML(post.description || '')}</p>
                <p class="post-author">Posted by ${escapeHTML(post.username)}</p>`;
            if (post.username === req.session.username) {
                html += `<a class="action-link" href="/edit-post/${post.id}">Edit</a>
                    <form class="inline-form" action="/delete-post/${post.id}" method="POST" onsubmit="return confirm('Delete this concert post?')">
                        <button class="delete-button" type="submit">Delete</button>
                    </form>`;
            }
            html += '</article>';
        }

        html += pageEnd();
        res.send(html);

    } catch (error) {
        console.log(error);
        res.status(500).send('Could not load community experiences.');
    }
});

//Create Post endpoint
app.get('/create-post.html', requireLogin, (req, res) => {
    res.sendFile(path.join(__dirname, 'create-post.html'));
});

//Create Post submission endpoint
app.post('/create-post', requireLogin, async (req, res) => {
    const { artist, venue, concert_date, city, description } = req.body;
    if (typeof artist !== 'string' || !artist.trim()) {
        return res.status(400).send('Artist name is required. <a href="/create-post.html">Try again</a>');
    }
    try {
        await db.execute(
            'INSERT INTO concert_posts (username, artist, venue, concert_date, city, description) VALUES (?, ?, ?, ?, ?, ?)',
            [req.session.username, artist.trim(), venue || null, concert_date || null, city|| null, description || null]
        );
        res.redirect('/community-experiences.html');
    } catch (error) {
        console.log(error);
        res.status(500).send('Error creating concert post. <a href="/create-post.html">Try again</a>');
    }
});

//Edit Post endpoint
app.get('/edit-post/:id', requireLogin, async (req, res) => {
    try {
        const [rows] = await db.execute(
            'SELECT * FROM concert_posts WHERE id = ? AND username = ?',
            [req.params.id, req.session.username]
        );
        if (rows.length === 0) return res.status(404).send('Post not found or you do not own this post.');
        const post = rows[0];
        let html = pageStart('Edit Concert Post', req.session.username);
        html += `<h2>Edit your concert experience</h2>
            <form action="/edit-post/${post.id}" method="POST" class="post-form">
            <label>Artist name *</label><input name="artist" value="${escapeHTML(post.artist)}" required>
            <label>Venue</label><input name="venue" value="${escapeHTML(post.venue)}">
            <label>Concert date</label><input type="date" name="concert_date" value="${post.concert_date ? escapeHTML(post.concert_date) : ''}">
            <label>City</label><input name="city" value="${escapeHTML(post.city)}">
            <label>Description</label><textarea name="description" rows="5">${escapeHTML(post.description)}</textarea>
            <button type="submit">Save Changes</button> <a href="/community-experiences.html">Cancel</a></form>`;
        html += pageEnd();
        res.send(html);
    } catch (error) {
        console.log(error);
        res.status(500).send('Could not open the edit form.');
    }
});

//Edit Post submission endpoint
app.post('/edit-post/:id', requireLogin, async (req, res) => {
    const { artist, venue, concert_date, city, description } = req.body;
    if (typeof artist !== 'string' || !artist.trim()) return res.status(400).send('Artist name is required.');
    try {
        const [result] = await db.execute(
            'UPDATE concert_posts SET artist = ?, venue = ?, concert_date = ?, city = ?, description = ? WHERE id = ? AND username = ?',
            [artist.trim(), venue || null, concert_date || null, city || null, description || null, req.params.id, req.session.username]
        );
        if (result.affectedRows === 0) return res.status(404).send('Post not found or you do not own this post.');
        res.redirect('/community-experiences.html');
    } catch (error) {
        console.log(error);
        res.status(500).send('Could not update the post.');
    }
});

//Delete Post endpoint
app.post('/delete-post/:id', requireLogin, async (req, res) => {
    try {
        const [result] = await db.execute(
            'DELETE FROM concert_posts WHERE id = ? AND username = ?',
            [req.params.id, req.session.username]
        );
        if (result.affectedRows === 0) return res.status(404).send('Post not found or you do not own this post.');
        res.redirect('/community-experiences.html');
    } catch (error) {
        console.log(error);
        res.status(500).send('Could not delete the post.');
    }
});

//Profile endpoint
app.get('/profile', requireLogin,(req, res) => {
    let html = pageStart('My Profile', req.session.username);
    html += `<h2>Welcome back, ${escapeHTML(req.session.username)}!</h2>
        <p>You are successfully logged in to Concert Guide.</p>
        <p>From here, you can create and manage your concert experiences.</p>
        <p><a class="action-link" href="/community-experiences.html">View Community Experiences</a></p>`;
    html += pageEnd();
    res.send(html);
});

//Logout endpoint
app.get('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) return res.status(500).send('Error logging out.');
        res.clearCookie('connect.sid');
        res.redirect('/login.html');
        });
});

//Serve static files
app.get('/', (req, res) => res.redirect('/index.html'));
app.use((req, res, next) => {
    const publicFiles = ['/index.html', '/about.html', '/preparation.html',
        '/login.html', '/register.html', '/style.css', '/script.js',
        '/concert_crowd.jpg', '/at_bts_concert.jpg', '/el_paso_line.jpg', '/fans.jpg'];
    if (!publicFiles.includes(req.path)) return res.status(404).send('Page not found.');
    next();
});
app.use(express.static(__dirname));

//Start server
app.listen(PORT, () => {
    console.log(`Concert Guide running at http://localhost:${PORT}`);
});