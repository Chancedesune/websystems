(function() {
    const STORAGE_CURRENT_USER = 'sipCurrentUser';
    const STORAGE_AUTH_TOKEN = 'sipAuthToken';
    const STORAGE_REDIRECT = 'sipRedirectAfterLogin';
    const ADMIN_ROLE = 'admin';

    function getStoredToken() {
        return localStorage.getItem(STORAGE_AUTH_TOKEN);
    }

    function setStoredToken(token) {
        localStorage.setItem(STORAGE_AUTH_TOKEN, token);
    }

    function clearStoredToken() {
        localStorage.removeItem(STORAGE_AUTH_TOKEN);
    }

    function getCurrentUser() {
        try { return JSON.parse(localStorage.getItem(STORAGE_CURRENT_USER) || 'null'); }
        catch { return null; }
    }

    function setCurrentUser(user) {
        localStorage.setItem(STORAGE_CURRENT_USER, JSON.stringify(user));
        window.dispatchEvent(new Event('authChanged'));
    }

    function clearCurrentUser() {
        clearStoredToken();
        localStorage.removeItem(STORAGE_CURRENT_USER);
        window.dispatchEvent(new Event('authChanged'));
    }

    async function apiRequest(path, options = {}) {
        const headers = options.headers || {};
        const token = getStoredToken();
        if (token) {
            headers.Authorization = 'Bearer ' + token;
        }
        if (options.body && !(options.body instanceof FormData)) {
            headers['Content-Type'] = 'application/json';
        }
        const response = await fetch(path, { ...options, headers });
        const data = await response.json().catch(() => ({}));
        return { response, data };
    }

    async function signup(account) {
        const { response, data } = await apiRequest('/api/signup', {
            method: 'POST',
            body: JSON.stringify(account)
        });
        if (!response.ok) {
            return { success: false, error: data.error || 'Signup failed.' };
        }
        setStoredToken(data.token);
        setCurrentUser(data.user);
        return { success: true };
    }

    async function login(email, password) {
        const { response, data } = await apiRequest('/api/login', {
            method: 'POST',
            body: JSON.stringify({ email, password })
        });
        if (!response.ok) {
            return { success: false, error: data.error || 'Login failed.' };
        }
        setStoredToken(data.token);
        setCurrentUser(data.user);
        return { success: true, role: data.user.role };
    }

    function getPageName() {
        return window.location.pathname.split('/').pop() || 'index.html';
    }

    function updateAuthNav() {
        const authNav = document.getElementById('auth-nav');
        if (!authNav) return;

        const user = getCurrentUser();
        if (user) {
            let html = `<span class="nav-user">Hi, ${user.name}</span> <a href="#" id="logout-link">Logout</a>`;
            if (user.role === ADMIN_ROLE) {
                html = `<a href="db.html">Admin</a> | ${html}`;
            }
            authNav.innerHTML = `<div class="auth-wrapper">${html}</div>`;
            const logoutLink = document.getElementById('logout-link');
            if (logoutLink) {
                logoutLink.addEventListener('click', function(event) {
                    event.preventDefault();
                    clearCurrentUser();
                    window.location = 'index.html';
                });
            }
        } else {
            authNav.innerHTML = '<a href="login.html">Login</a> | <a href="signup.html">Sign Up</a>';
        }
    }

    function getStoredRedirect() {
        return localStorage.getItem(STORAGE_REDIRECT) || null;
    }

    function clearStoredRedirect() {
        localStorage.removeItem(STORAGE_REDIRECT);
    }

    function setStoredRedirect(redirect) {
        if (redirect) {
            localStorage.setItem(STORAGE_REDIRECT, redirect);
        }
    }

    function requireLogin(redirectTo) {
        if (!getCurrentUser()) {
            if (redirectTo) setStoredRedirect(redirectTo);
            window.location = 'login.html';
            return false;
        }
        return true;
    }

    function protectAdmin() {
        const user = getCurrentUser();
        if (!user || user.role !== ADMIN_ROLE) {
            window.location = 'login.html?unauthorized=1';
            return false;
        }
        return true;
    }

    function redirectAfterLogin() {
        const redirectTo = getStoredRedirect();
        if (redirectTo) {
            clearStoredRedirect();
            window.location = redirectTo;
            return true;
        }
        return false;
    }

    async function handleLoginPage() {
        const form = document.getElementById('login-form');
        if (!form) return;

        const errorText = document.getElementById('login-error');
        const messageBox = document.getElementById('auth-message');
        if (messageBox) {
            const params = new URLSearchParams(window.location.search);
            if (params.get('signup') === 'success') {
                messageBox.textContent = 'Account created. Please log in.';
            }
            if (params.get('unauthorized') === '1') {
                messageBox.textContent = 'Admin access required. Please sign in with an admin account.';
            }
        }

        form.addEventListener('submit', async function(event) {
            event.preventDefault();
            const email = form.email.value.trim();
            const password = form.password.value;
            const result = await login(email, password);

            if (!result.success) {
                if (errorText) errorText.textContent = result.error;
                return;
            }

            const redirectTo = getStoredRedirect();
            clearStoredRedirect();
            window.location = redirectTo || (result.role === ADMIN_ROLE ? 'db.html' : 'products.html');
        });
    }

    function redirectLoggedInOnAuthPages() {
        const user = getCurrentUser();
        if (!user) return;
        const page = getPageName();
        if (page === 'login.html' || page === 'signup.html') {
            window.location = user.role === ADMIN_ROLE ? 'db.html' : 'products.html';
        }
    }

    function handlePageProtection() {
        const page = getPageName();
        if (page === 'cart.html') {
            requireLogin(window.location.href);
        }
        if (page === 'db.html') {
            protectAdmin();
        }
    }

    document.addEventListener('DOMContentLoaded', function() {
        updateAuthNav();
        handleLoginPage();
        redirectLoggedInOnAuthPages();
        handlePageProtection();
    });

    window.auth = {
        createCustomer: signup,
        login,
        getCurrentUser,
        getToken: getStoredToken,
        authHeader: function() {
            const token = getStoredToken();
            return token ? { Authorization: 'Bearer ' + token } : {};
        },
        isLoggedIn: function() { return !!getCurrentUser(); },
        isAdmin: function() { const user = getCurrentUser(); return user && user.role === ADMIN_ROLE; },
        requireLogin,
        protectAdmin,
        redirectAfterLogin,
        logout: clearCurrentUser,
        updateAuthNav
    };
})();
