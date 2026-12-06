// Types for cloudflare-jsd's public API. docs/api.md describes each call.

export type HeaderPairs = Array<[name: string, value: string]>;

export interface Identity {
    /** The User-Agent the page was loaded with. Required. */
    userAgent: string;
    /** The page load's Accept-Language; becomes navigator.languages. Default "en-US,en;q=0.9". */
    acceptLanguage?: string;
    /** The page load's sec-ch-ua. Built from the user-agent when left out. */
    secUa?: string;
    /** The page load's sec-ch-ua-platform. Built from the user-agent when left out. */
    secPlatform?: string;
    /** The page load's sec-ch-ua-mobile: "?1" on a phone. It has to agree with the user-agent. */
    secUaMobile?: "?0" | "?1";
    /** navigator.platform ("Win32", "MacIntel", "Linux armv81"). Read off the user-agent when left out. */
    navigatorPlatform?: string;
    /** IANA time zone of the exit IP. Default: this machine's. */
    timeZone?: string;
    /** Any text that stays the same for one browser profile. */
    seed?: string;
}

export interface OutgoingRequest {
    url: string;
    method: "GET" | "POST";
    /** Send in this order. */
    headers: HeaderPairs;
    /** Chrome's HTTP/2 pseudo-header order, without colons. */
    pseudoHeaderOrder: string[];
    body?: string;
}

export interface IncomingResponse {
    status: number;
    /** set-cookie as an array or a string; names in any case. */
    headers: Record<string, string | string[] | undefined>;
    /** The text, or its bytes (a Buffer is one). */
    body: string | Uint8Array;
}

export interface SolveOptions {
    pageUrl: string;
    /** The page's body, as served. */
    html: string;
    identity: Identity;
    /** Sends one call through the client that loaded the page. Must not follow redirects. */
    request(call: OutgoingRequest): Promise<IncomingResponse | null | undefined>;
    /** The jar's cookies for a URL, as "name=value" pairs; read again before each call. */
    cookies?(target: { url: string }): string[] | Promise<string[]>;
    /** Stores the cookies an answer set; awaited before the next call. */
    onSetCookie?(answer: { url: string; setCookie: string[] }): void | Promise<void>;
    now?: Date;
}

export interface CensusName {
    browser: string;
    major: number;
}

export type SolveResult =
    | { solved: true; build: string; zone: string; census: CensusName; setCookie: string[] }
    | { solved: false; skipped: string };

export interface PageParams {
    /** The ray. */
    r: string;
    /** Base64 of the issue time in seconds. */
    t: string;
    api?: boolean;
    u?: string;
    ut?: string;
    i?: number;
    [name: string]: unknown;
}

export interface ScriptFacts {
    alphabet: string;
    build: string;
    token: string;
    zone: string;
}

export interface BuildRequestOptions {
    pageUrl: string;
    html: string;
    params: PageParams;
    script: ScriptFacts;
    identity: Identity;
    now?: Date;
}

export interface StoredCensus {
    browser: string;
    major: number;
    platform: string;
    variant: string;
    file: string;
}

export class JsdError extends Error {
    readonly name: "JsdError";
    readonly jsd: true;
    /** The served script is not the program this encoder was written for. Nothing was posted. */
    readonly shape?: true;
    /** The caller's request function returned nothing. */
    readonly transport?: true;
}

export function solve(options: SolveOptions): Promise<SolveResult>;
export function readPageParams(page: { html: string }): PageParams | null;
export function readScript(script: { script: string; scriptUrl?: string }): ScriptFacts;
export function buildRequest(options: BuildRequestOptions): { url: string; body: string; census: CensusName };
export function encodePayload(payload: { text: string; alphabet: string }): string;
export function decodePayload(payload: { body: string; alphabet: string }): { text: string; compressed: boolean };
export const censusList: StoredCensus[];
