document.addEventListener('DOMContentLoaded', () => {
    
    // Elements
    const loginView = document.getElementById('login-view');
    const dashboardView = document.getElementById('dashboard-view');
    const loginForm = document.getElementById('login-form');
    const userDisplay = document.getElementById('user-display');
    const logoutBtn = document.getElementById('logout-btn');
    const groupsContainer = document.getElementById('groups-container');
    const subjectFilter = document.getElementById('subject-filter');
    
    // Modal Elements
    const createModal = document.getElementById('create-modal');
    const showCreateModalBtn = document.getElementById('show-create-modal-btn');
    const closeCreateModalBtn = document.getElementById('close-create-modal');
    const cancelCreateBtn = document.getElementById('cancel-create-btn');
    const createGroupForm = document.getElementById('create-group-form');

    const membersModal = document.getElementById('members-modal');
    const closeMembersModalBtn = document.getElementById('close-members-modal');
    const membersList = document.getElementById('members-list');
    const membersModalSubject = document.getElementById('members-modal-subject');
    const membersModalTopic = document.getElementById('members-modal-topic');

    // State
    let currentUser = null;

    // Initialization check
    checkAuth();

    // Event Listeners
    loginForm.addEventListener('submit', handleLogin);
    logoutBtn.addEventListener('click', handleLogout);
    
    document.getElementById('visitor-btn').addEventListener('click', handleVisitorMode);
    
    document.getElementById('role').addEventListener('change', (e) => {
        const prefGroup = document.getElementById('preferred-subject-group');
        const intGroup = document.getElementById('interests-group');
        if (e.target.value === 'Admin') {
            prefGroup.classList.add('hidden');
            intGroup.classList.add('hidden');
        } else {
            prefGroup.classList.remove('hidden');
            intGroup.classList.remove('hidden');
        }
    });
    
    // Filter
    let filterTimeout;
    subjectFilter.addEventListener('input', (e) => {
        clearTimeout(filterTimeout);
        filterTimeout = setTimeout(() => {
            fetchGroups(e.target.value);
        }, 300);
    });

    // Create Modal logic
    showCreateModalBtn.addEventListener('click', () => createModal.classList.remove('hidden'));
    closeCreateModalBtn.addEventListener('click', () => createModal.classList.add('hidden'));
    cancelCreateBtn.addEventListener('click', () => createModal.classList.add('hidden'));
    
    createGroupForm.addEventListener('submit', handleCreateGroup);

    // Members Modal logic
    closeMembersModalBtn.addEventListener('click', () => membersModal.classList.add('hidden'));

    // --- Actions ---

    async function checkAuth() {
        try {
            const res = await fetch('/api/me');
            if (res.ok) {
                currentUser = await res.json();
                showDashboard();
            } else {
                showLogin();
            }
        } catch (error) {
            showLogin();
        }
    }

    async function handleLogin(e) {
        e.preventDefault();
        const name = document.getElementById('name').value;
        const email = document.getElementById('email').value;
        const role = document.getElementById('role').value;
        const preferredSubject = role === 'Student' ? document.getElementById('preferred-subject').value : '';
        const interests = role === 'Student' ? document.getElementById('interests').value : '';

        try {
            const res = await fetch('/api/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, email, role, preferredSubject, interests })
            });

            if (res.ok) {
                checkAuth();
            } else {
                const data = await res.json();
                alert(data.error || 'Login failed');
            }
        } catch (err) {
            alert('Connection error');
        }
    }

    async function handleLogout() {
        if (currentUser) {
            await fetch('/api/logout', { method: 'POST' });
        }
        currentUser = null;
        showLogin();
    }

    function handleVisitorMode() {
        currentUser = null;
        showDashboard();
    }

    async function handleCreateGroup(e) {
        e.preventDefault();
        const subject = document.getElementById('group-subject').value;
        const topic = document.getElementById('group-topic').value;
        const examTarget = document.getElementById('group-exam').value;

        try {
            const res = await fetch('/api/groups', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ subject, topic, examTarget })
            });

            if (res.ok) {
                createModal.classList.add('hidden');
                createGroupForm.reset();
                fetchGroups(subjectFilter.value); // refresh list
            } else {
                const data = await res.json();
                alert(data.error || 'Failed to create group');
            }
        } catch (err) {
            alert('Connection error');
        }
    }

    async function handleJoinGroup(groupId) {
        try {
            const res = await fetch(`/api/groups/${groupId}/join`, {
                method: 'POST'
            });

            if (res.ok) {
                fetchGroups(subjectFilter.value); // refresh list
            } else {
                const data = await res.json();
                alert(data.error || 'Failed to join group');
            }
        } catch (err) {
            alert('Connection error');
        }
    }

    async function showMembers(groupId) {
        try {
            const res = await fetch(`/api/groups/${groupId}/members`);
            if (res.ok) {
                const data = await res.json();
                
                membersModalSubject.textContent = data.group.subject;
                membersModalTopic.textContent = data.group.topic;
                
                membersList.innerHTML = '';
                data.members.forEach(member => {
                    const li = document.createElement('li');
                    li.className = 'member-item';
                    
                    const initials = member.name.substring(0, 2).toUpperCase();
                    
                    li.innerHTML = `
                        <div class="member-avatar">${initials}</div>
                        <div class="member-details">
                            <span class="member-name">${member.name}</span>
                            <span class="member-email">${member.email}</span>
                        </div>
                    `;
                    membersList.appendChild(li);
                });

                membersModal.classList.remove('hidden');
            }
        } catch (err) {
            console.error(err);
            alert('Failed to fetch members');
        }
    }


    // --- UI Render ---

    function showLogin() {
        loginView.classList.remove('hidden');
        dashboardView.classList.add('hidden');
        loginForm.reset();
    }

    function showDashboard() {
        loginView.classList.add('hidden');
        dashboardView.classList.remove('hidden');
        
        if (currentUser) {
            userDisplay.textContent = currentUser.name + (currentUser.role === 'Admin' ? ' (Admin)' : '');
            showCreateModalBtn.classList.remove('hidden');
            logoutBtn.textContent = 'Logout';
            fetchRecommendations();
            if (currentUser.role === 'Admin') {
                document.getElementById('admin-panel').classList.remove('hidden');
                fetchUsers();
            } else {
                document.getElementById('admin-panel').classList.add('hidden');
            }
        } else {
            userDisplay.textContent = 'Visitor';
            showCreateModalBtn.classList.add('hidden');
            logoutBtn.textContent = 'Back to Login';
            document.getElementById('recommendations-section').classList.add('hidden');
            document.getElementById('admin-panel').classList.add('hidden');
        }
        
        fetchGroups();
    }

    async function fetchGroups(filter = '') {
        try {
            let url = '/api/groups';
            if (filter) url += `?subject=${encodeURIComponent(filter)}`;
            
            const res = await fetch(url);
            if (res.ok) {
                const groups = await res.json();
                renderGroups(groups);
            }
        } catch (err) {
            console.error('Failed to fetch groups', err);
        }
    }

    function renderGroups(groups, container = groupsContainer, isRecommendations = false) {
        container.innerHTML = '';
        
        if (groups.length === 0) {
            container.innerHTML = `<div class="text-muted" style="grid-column: 1/-1; text-align: center; padding: 2rem;">No study groups found.</div>`;
            return;
        }

        groups.forEach(group => {
            const card = document.createElement('div');
            card.className = 'card';
            if (isRecommendations) card.style.border = '1px solid var(--primary)';
            
            // Build buttons conditionally
            let actionsHTML = '';
            
            if (!currentUser) {
                // Visitor - no actions
            } else if (currentUser.role === 'Admin') {
                actionsHTML += `<button class="btn danger delete-btn" data-id="${group.id}">Delete</button>`;
                actionsHTML += `<button class="btn primary members-btn" data-id="${group.id}">Members</button>`;
            } else {
                if (group.is_member) {
                    actionsHTML += `<button class="btn success-btn disabled" disabled>Joined</button>`;
                } else {
                    actionsHTML += `<button class="btn secondary join-btn" data-id="${group.id}">Join</button>`;
                }
                actionsHTML += `<button class="btn primary members-btn" data-id="${group.id}">Members</button>`;
            }

            card.innerHTML = `
                <div class="card-header">
                    <span class="badge">${group.subject}</span>
                </div>
                <h3 class="card-title">${group.topic}</h3>
                <p class="card-target">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" class="icon"><path d="M12 22S4 14 4 8C4 3.58172 7.58172 0 12 0C16.4183 0 20 3.58172 20 8C20 14 12 22 12 22Z" fill="currentColor"/></svg>
                    Target: ${group.exam_target}
                </p>
                <p class="text-muted" style="font-size: 0.75rem; margin-top: 0.5rem">Created by ${group.creator_name}</p>
                
                <div class="card-meta">
                    <span class="member-count">${group.current_members} Member${group.current_members > 1 ? 's' : ''}</span>
                    <div class="card-actions">
                        ${actionsHTML}
                    </div>
                </div>
            `;
            
            container.appendChild(card);
        });

        // Attach event listeners to newly created buttons
        container.querySelectorAll('.join-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.target.getAttribute('data-id');
                handleJoinGroup(id);
            });
        });

        container.querySelectorAll('.members-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.target.getAttribute('data-id');
                showMembers(id);
            });
        });

        container.querySelectorAll('.delete-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.target.getAttribute('data-id');
                handleDeleteGroup(id);
            });
        });
    }

    async function fetchRecommendations() {
        try {
            const res = await fetch('/api/recommendations');
            if (res.ok) {
                const groups = await res.json();
                if (groups.length > 0) {
                    document.getElementById('recommendations-section').classList.remove('hidden');
                    renderGroups(groups, document.getElementById('recommendations-container'), true);
                } else {
                    document.getElementById('recommendations-section').classList.add('hidden');
                }
            }
        } catch (err) {
            console.error('Failed to fetch', err);
        }
    }

    async function fetchUsers() {
        try {
            const res = await fetch('/api/users');
            if (res.ok) {
                const users = await res.json();
                const container = document.getElementById('users-container');
                container.innerHTML = '';
                users.forEach(user => {
                    const card = document.createElement('div');
                    card.className = 'card';
                    card.innerHTML = `
                        <h3 class="card-title">${user.name}</h3>
                        <p class="text-muted">${user.email}</p>
                        <div class="card-meta" style="margin-top: 1rem; border-top: none; padding-top: 0.5rem; flex-wrap: wrap;">
                            <span class="badge" style="background: var(--border); color: var(--text-main); margin-bottom: 0.5rem; display: inline-block;">${user.role}</span>
                            <div style="width: 100%;">
                                <span class="text-muted" style="font-size: 0.75rem; display: block;">Pref: ${user.preferred_subject || 'None'}</span>
                                <span class="text-muted" style="font-size: 0.75rem; display: block;">Interests: ${user.interests || 'None'}</span>
                            </div>
                        </div>
                    `;
                    container.appendChild(card);
                });
            }
        } catch (err) {
            console.error('Failed to fetch', err);
        }
    }

    async function handleDeleteGroup(groupId) {
        if (!confirm('Are you sure you want to delete this group?')) return;
        try {
            const res = await fetch(`/api/groups/${groupId}/delete`, { method: 'DELETE' });
            if (res.ok) {
                fetchGroups(subjectFilter.value);
                fetchRecommendations();
            } else {
                const data = await res.json();
                alert(data.error || 'Failed to delete');
            }
        } catch (err) { alert('Error'); }
    }

    // Close Modals on outside click
    window.addEventListener('click', (e) => {
        if (e.target === createModal) createModal.classList.add('hidden');
        if (e.target === membersModal) membersModal.classList.add('hidden');
    });

});
