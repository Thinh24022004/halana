import { API_BASE_URL } from '@/services/api'

export interface AuthError {
    message: string;
    field?: string;
    code?: string;
    status?: number;
}

export interface RegisterData {
    username: string;
    email: string;
    password: string;
    confirmPassword: string;
}

export interface LoginData {
    username: string;
    password: string;
}

export interface GoogleLoginData {
    credential: string; // Google ID token
}

export interface AuthResponse {
    success: boolean;
    error?: AuthError;
    data?: any;
}

/**
 * Register a new user
 * @param data Registration data
 * @returns Response with success status and error information if any
 */
export async function registerUser(data: RegisterData): Promise<AuthResponse> {
    try {
        // Client-side validation
        if (!data.username || !data.email || !data.password || !data.confirmPassword) {
            return {
                success: false,
                error: { message: "signup.errors.allFieldsRequired" }
            };
        }

        if (data.password !== data.confirmPassword) {
            return {
                success: false,
                error: { message: "signup.errors.passwordMismatch", field: "confirmPassword" }
            };
        }

        if (data.password.length < 6) {
            return {
                success: false,
                error: { message: "Password must be at least 6 characters long.", field: "password" }
            };
        }

        // Check for at least one special character
        if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(data.password)) {
            return {
                success: false,
                error: { message: "Password must contain at least one special character.", field: "password" }
            };
        }

        // Check for at least one number
        if (!/\d/.test(data.password)) {
            return {
                success: false,
                error: { message: "Password must contain at least one number.", field: "password" }
            };
        }

        // Check for at least one letter
        if (!/[a-zA-Z]/.test(data.password)) {
            return {
                success: false,
                error: { message: "Password must contain at least one letter.", field: "password" }
            };
        }

        // Call the API
        const response = await fetch(`${API_BASE_URL}/auth/register`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            credentials: "include",
            body: JSON.stringify(data),
        });

        const result = await response.json();

        if (!response.ok) {
            return {
                success: false,
                error: {
                    message: typeof result.error === 'string' ? result.error : "signup.errors.registrationFailed",
                    field: result.field
                }
            };
        }

        return {
            success: true,
            data: result.account
        };
    } catch (err) {
        return {
            success: false,
            error: {
                message: err instanceof Error ? err.message : "signup.errors.unexpectedError"
            }
        };
    }
}

/**
 * Authenticate a user
 * @param data Login credentials
 * @returns Response with success status and auth tokens if successful
 */
function encodeBase64Url(value: unknown): string {
    const json = typeof value === 'string' ? value : JSON.stringify(value)
    return btoa(json)
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/g, '')
}

function createDemoToken(user: { id: string; role: string; username: string; email: string }) {
    const header = encodeBase64Url({ alg: 'HS256', typ: 'JWT' })
    const payload = encodeBase64Url({
        accountId: user.id,
        userId: user.id,
        role: user.role,
        username: user.username,
        email: user.email,
        provider: 'email',
        exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24,
    })
    return `${header}.${payload}.demo-signature`
}

export async function loginUser(data: LoginData): Promise<AuthResponse> {
    try {
        // Client-side validation
        if (!data.username || !data.password) {
            return {
                success: false,
                error: { message: "Username and password are required" }
            };
        }

        const normalizedUsername = data.username.trim().toLowerCase();
        const demoAccounts: Record<string, { password: string; user: { id: string; role: string; username: string; email: string } }> = {
            'customer@example.com': {
                password: 'Password123!',
                user: {
                    id: 'demo-customer',
                    role: 'Customer',
                    username: 'customer',
                    email: 'customer@example.com',
                },
            },
            'admin@example.com': {
                password: 'Password123!',
                user: {
                    id: 'demo-admin',
                    role: 'Admin',
                    username: 'admin',
                    email: 'admin@example.com',
                },
            },
            'enterprise@example.com': {
                password: 'Password123!',
                user: {
                    id: 'demo-enterprise',
                    role: 'Enterprise',
                    username: 'enterprise',
                    email: 'enterprise@example.com',
                },
            },
            customer: {
                password: 'Password123!',
                user: {
                    id: 'demo-customer',
                    role: 'Customer',
                    username: 'customer',
                    email: 'customer@example.com',
                },
            },
            admin: {
                password: 'Password123!',
                user: {
                    id: 'demo-admin',
                    role: 'Admin',
                    username: 'admin',
                    email: 'admin@example.com',
                },
            },
            enterprise: {
                password: 'Password123!',
                user: {
                    id: 'demo-enterprise',
                    role: 'Enterprise',
                    username: 'enterprise',
                    email: 'enterprise@example.com',
                },
            },
        };

        const matchedDemoUser = demoAccounts[normalizedUsername];
        const isDemoLogin = process.env.NODE_ENV === 'development' && matchedDemoUser && data.password === matchedDemoUser.password;

        // Demo accounts are only a fallback for development WITHOUT a running backend.
        // The real API is always tried first, so seeded backend accounts work normally.
        const demoResult: AuthResponse | null = isDemoLogin
            ? {
                success: true,
                data: {
                    accessToken: createDemoToken(matchedDemoUser.user),
                    user: matchedDemoUser.user,
                    message: 'Demo login successful (backend unavailable)',
                },
            }
            : null;

        // Call the API
        let response: Response;
        try {
            response = await fetch(`${API_BASE_URL}/auth/login`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                credentials: "include",
                body: JSON.stringify(data),
            });
        } catch (networkError) {
            if (demoResult) return demoResult;
            throw networkError;
        }

        const text = await response.text();
        let result: any = null;

        if (text) {
            try {
                result = JSON.parse(text);
            } catch {
                if (demoResult) return demoResult;
                return {
                    success: false,
                    error: {
                        message: "The backend is not available or returned an invalid response. Please start the API server first.",
                        status: response.status || 503,
                    }
                };
            }
        }

        if (!response.ok) {
            if (response.status === 403) {
                const msg =
                    typeof result?.error === 'string'
                        ? result.error
                        : 'Your account has been locked. Please contact support.';
                const code =
                    typeof result?.code === 'string'
                        ? result.code
                        : 'FORBIDDEN';
                return {
                    success: false,
                    error: {
                        message: msg,
                        code,
                        status: 403,
                    },
                };
            }
            return {
                success: false,
                error: {
                    message: result?.error || "Invalid username or password"
                }
            };
        }

        return {
            success: true,
            data: result
        };
    } catch (err) {
        return {
            success: false,
            error: {
                message: err instanceof Error ? err.message : "An unexpected error occurred"
            }
        };
    }
}

/**
 * Authenticate with Google
 * @param data Google credential data
 * @returns Response with success status and auth tokens if successful
 */
export async function loginWithGoogle(data: GoogleLoginData): Promise<AuthResponse> {
    try {
        // Client-side validation
        if (!data.credential) {
            return {
                success: false,
                error: { message: "Google credential is required" }
            };
        }

        // Call the API
        const response = await fetch(`${API_BASE_URL}/auth/google`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            credentials: "include",
            body: JSON.stringify(data),
        });

        const result = await response.json();

        if (!response.ok) {
            return {
                success: false,
                error: {
                    message: result.error || "Google authentication failed"
                }
            };
        }

        return {
            success: true,
            data: result
        };
    } catch (err) {
        return {
            success: false,
            error: {
                message: err instanceof Error ? err.message : "An unexpected error occurred"
            }
        };
    }
}
