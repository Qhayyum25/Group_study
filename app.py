import sqlite3
from flask import Flask, request, jsonify, session, render_template
import os

app = Flask(__name__)
app.secret_key = "smart_study_group_secret" # Simplified for demo purposes
app.config['STATIC_FOLDER'] = 'static'

DB_FILE = "database.db"

def get_db_connection():
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db_connection()
    c = conn.cursor()
    # Users table
    c.execute('''
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            role TEXT NOT NULL DEFAULT 'Student',
            preferred_subject TEXT,
            interests TEXT
        )
    ''')
    # Groups table
    c.execute('''
        CREATE TABLE IF NOT EXISTS groups (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            subject TEXT NOT NULL,
            topic TEXT NOT NULL,
            exam_target TEXT NOT NULL,
            creator_id INTEGER,
            FOREIGN KEY (creator_id) REFERENCES users (id)
        )
    ''')
    # Group members mapping table
    c.execute('''
        CREATE TABLE IF NOT EXISTS group_members (
            group_id INTEGER,
            user_id INTEGER,
            PRIMARY KEY (group_id, user_id),
            FOREIGN KEY (group_id) REFERENCES groups (id),
            FOREIGN KEY (user_id) REFERENCES users (id)
        )
    ''')
    conn.commit()
    conn.close()

# Initialize DB on startup
if not os.path.exists(DB_FILE):
    init_db()

# ---- Routes ----

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/me', methods=['GET'])
def get_me():
    user_id = session.get('user_id')
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
    
    conn = get_db_connection()
    user = conn.execute('SELECT id, name, email, role, preferred_subject, interests FROM users WHERE id = ?', (user_id,)).fetchone()
    conn.close()
    
    if user:
        return jsonify(dict(user))
    return jsonify({"error": "User not found"}), 404

@app.route('/api/login', methods=['POST'])
def login():
    data = request.json
    name = data.get('name')
    email = data.get('email')
    role = data.get('role', 'Student')
    preferred_subject = data.get('preferredSubject', '')
    interests = data.get('interests', '')
    
    if not name or not email:
        return jsonify({"error": "Name and email required"}), 400
        
    conn = get_db_connection()
    # Check if user exists
    user = conn.execute('SELECT * FROM users WHERE email = ?', (email,)).fetchone()
    
    if not user:
        # Create new user
        cursor = conn.execute('INSERT INTO users (name, email, role, preferred_subject, interests) VALUES (?, ?, ?, ?, ?)', (name, email, role, preferred_subject, interests))
        user_id = cursor.lastrowid
        conn.commit()
    else:
        # Update user
        user_id = user['id']
        conn.execute('UPDATE users SET name = ?, role = ?, preferred_subject = ?, interests = ? WHERE id = ?', (name, role, preferred_subject, interests, user_id))
        conn.commit()
            
    conn.close()
    
    # Save session
    session['user_id'] = user_id
    return jsonify({"message": "Logged in successfully", "user_id": user_id})

@app.route('/api/logout', methods=['POST'])
def logout():
    session.clear()
    return jsonify({"message": "Logged out"})

@app.route('/api/groups', methods=['GET'])
def get_groups():
    subject_filter = request.args.get('subject')
    conn = get_db_connection()
    
    query = '''
        SELECT g.*, u.name as creator_name,
        (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id = g.id) as current_members
        FROM groups g
        JOIN users u ON g.creator_id = u.id
    '''
    params = []
    
    if subject_filter:
        query += ' WHERE g.subject LIKE ?'
        params.append(f'%{subject_filter}%')
        
    groups = conn.execute(query, params).fetchall()
    
    # Needs to check if logged-in user is a member of each
    user_id = session.get('user_id')
    results = []
    for g in groups:
        g_dict = dict(g)
        is_member = False
        if user_id:
            member = conn.execute('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', (g['id'], user_id)).fetchone()
            if member:
                is_member = True
        g_dict['is_member'] = is_member
        results.append(g_dict)
        
    conn.close()
    return jsonify(results)

@app.route('/api/groups', methods=['POST'])
def create_group():
    user_id = session.get('user_id')
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
        
    data = request.json
    subject = data.get('subject')
    topic = data.get('topic')
    exam_target = data.get('examTarget')
    
    if not subject or not topic or not exam_target:
        return jsonify({"error": "All fields required"}), 400
        
    conn = get_db_connection()
    cursor = conn.execute(
        'INSERT INTO groups (subject, topic, exam_target, creator_id) VALUES (?, ?, ?, ?)',
        (subject, topic, exam_target, user_id)
    )
    group_id = cursor.lastrowid
    
    # Add creator as a member
    conn.execute(
        'INSERT INTO group_members (group_id, user_id) VALUES (?, ?)',
        (group_id, user_id)
    )
    conn.commit()
    conn.close()
    
    return jsonify({"message": "Group created successfully", "group_id": group_id})

@app.route('/api/groups/<int:group_id>/join', methods=['POST'])
def join_group(group_id):
    user_id = session.get('user_id')
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
        
    conn = get_db_connection()
    try:
        conn.execute(
            'INSERT INTO group_members (group_id, user_id) VALUES (?, ?)',
            (group_id, user_id)
        )
        conn.commit()
        success = True
        msg = "Joined successfully"
    except sqlite3.IntegrityError:
        success = False
        msg = "Already a member"
    finally:
        conn.close()
        
    if success:
        return jsonify({"message": msg})
    else:
        return jsonify({"error": msg}), 400

@app.route('/api/groups/<int:group_id>/members', methods=['GET'])
def get_group_members(group_id):
    user_id = session.get('user_id')
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
        
    conn = get_db_connection()
    members = conn.execute('''
        SELECT u.id, u.name, u.email 
        FROM users u 
        JOIN group_members gm ON u.id = gm.user_id 
        WHERE gm.group_id = ?
    ''', (group_id,)).fetchall()
    
    # get group details
    group = conn.execute('SELECT subject, topic FROM groups WHERE id = ?', (group_id,)).fetchone()
    conn.close()
    
    return jsonify({
        "group": dict(group) if group else None,
        "members": [dict(m) for m in members]
    })

@app.route('/api/recommendations', methods=['GET'])
def get_recommendations():
    user_id = session.get('user_id')
    if not user_id:
        return jsonify([])
        
    conn = get_db_connection()
    user = conn.execute('SELECT preferred_subject, interests FROM users WHERE id = ?', (user_id,)).fetchone()
    if not user:
        conn.close()
        return jsonify([])
        
    pref = user['preferred_subject'] or ''
    interests = user['interests'] or ''
    
    groups = []
    if pref or interests:
        query = '''
            SELECT g.*, u.name as creator_name,
            (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id = g.id) as current_members
            FROM groups g
            JOIN users u ON g.creator_id = u.id
            WHERE (
                (g.subject LIKE ? AND ? != '') 
                OR 
                (g.topic LIKE ? AND ? != '')
            )
            AND g.id NOT IN (SELECT group_id FROM group_members WHERE user_id = ?)
            ORDER BY current_members DESC
            LIMIT 5
        '''
        groups = conn.execute(query, (f'%{pref}%', pref, f'%{interests}%', interests, user_id)).fetchall()
    
    if not groups:
        # Fallback globally popular
        query = '''
            SELECT g.*, u.name as creator_name,
            (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id = g.id) as current_members
            FROM groups g
            JOIN users u ON g.creator_id = u.id
            WHERE g.id NOT IN (SELECT group_id FROM group_members WHERE user_id = ?)
            ORDER BY current_members DESC
            LIMIT 5
        '''
        groups = conn.execute(query, (user_id,)).fetchall()

    results = []
    for g in groups:
        g_dict = dict(g)
        g_dict['is_member'] = False
        g_dict['recommended'] = True
        results.append(g_dict)
        
    conn.close()
    return jsonify(results)

@app.route('/api/groups/<int:group_id>/delete', methods=['DELETE'])
def delete_group(group_id):
    user_id = session.get('user_id')
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
        
    conn = get_db_connection()
    user = conn.execute('SELECT role FROM users WHERE id = ?', (user_id,)).fetchone()
    
    if not user or user['role'] != 'Admin':
        conn.close()
        return jsonify({"error": "Admin access required"}), 403
        
    conn.execute('DELETE FROM group_members WHERE group_id = ?', (group_id,))
    conn.execute('DELETE FROM groups WHERE id = ?', (group_id,))
    conn.commit()
    conn.close()
    
    return jsonify({"message": "Group deleted successfully"})

@app.route('/api/users', methods=['GET'])
def get_users():
    user_id = session.get('user_id')
    if not user_id:
        return jsonify({"error": "Unauthorized"}), 401
    
    conn = get_db_connection()
    user = conn.execute('SELECT role FROM users WHERE id = ?', (user_id,)).fetchone()
    
    if not user or user['role'] != 'Admin':
        conn.close()
        return jsonify({"error": "Admin access required"}), 403
        
    users = conn.execute('SELECT id, name, email, role, preferred_subject, interests FROM users').fetchall()
    conn.close()
    
    return jsonify([dict(u) for u in users])

if __name__ == '__main__':
    # Initialize again just in case testing locally
    init_db()
    app.run(debug=True)
