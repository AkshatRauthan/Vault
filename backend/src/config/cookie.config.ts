import { CookieOptions } from 'express';
import ServerConfig from "./server.config";

const isProd = (ServerConfig.NODE_ENV === 'production');
const useSecureCookies = process.env.COOKIE_SECURE !== undefined
    ? process.env.COOKIE_SECURE === 'true'
    : isProd;

export const CookieConfig = {
    
    shortSessionToken: {
        path: '/',
        signed: true,
        httpOnly: true,
        secure: useSecureCookies,
        sameSite: 'strict',
        maxAge: ServerConfig.SHORT_SESSION_EXPIRY * 1000,
    } as CookieOptions,
    
    longSessionToken: {
        path: '/',
        signed: true,
        httpOnly: true,
        secure: useSecureCookies,
        sameSite: 'strict',
        maxAge: ServerConfig.LONG_SESSION_EXPIRY * 1000,
    } as CookieOptions,
    
    sessionCookieName: useSecureCookies ? '__Host-sid' : 'sid',
};