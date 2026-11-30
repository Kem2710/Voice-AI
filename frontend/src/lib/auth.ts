import { API } from './api';

export type User = { id: string; name: string; email: string; role: 'USER' | 'ADMIN'; createdAt: string; avatar: string | null; hasPassword: boolean };
export class AuthError extends Error { constructor(message: string, public status: number) { super(message); } }
async function request<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(`${API}/auth/${path}`, {
    method: body ? 'POST' : 'GET', credentials: 'include', cache: 'no-store',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new AuthError(typeof data.message === 'string' ? data.message : 'Yêu cầu không thành công.', response.status);
  return data as T;
}
export const getMe = () => request<User>('me');
export const login = (email: string, password: string) => request<User>('login', { email, password });
export const register = (name: string, email: string, password: string) => request<User>('register', { name, email, password });
export const logout = () => request<{ ok: boolean }>('logout', {});

export type Session = { id: string; current: boolean; createdAt: string | null; expiresAt: string; userAgent: string | null };
export const updateProfile = (name: string, avatar: string | null) => request<User>('profile', { name, avatar });
export const changePassword = (currentPassword: string, newPassword: string) => request<{ok: boolean}>('password', { currentPassword, newPassword });
export const listSessions = () => request<Session[]>('sessions');
export const revokeSession = (id: string) => request<{ok: boolean}>('sessions/revoke', { id });
export const logoutAll = () => request<{ok: boolean}>('logout-all', {});

export type OAuthProvider = 'google' | 'facebook';
export const oauthStatus = () => request<Record<OAuthProvider, boolean>>('oauth/status');
export const oauthConnected = () => request<OAuthProvider[]>('oauth/connected');
export const oauthStart = (provider: OAuthProvider) => `${API}/auth/oauth/${provider}/start`;
export const oauthLink = (provider: OAuthProvider, password: string) => request<{url: string}>(`oauth/${provider}/link`, { password });
