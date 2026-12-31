import { memoryAdapter } from "better-auth/adapters/memory";
import { beforeEach, describe, expect, it, vi } from "vitest";

const BASE_URL = "http://localhost:3077";

type Row = Record<string, unknown>;

// auth.ts reads its environment and opens its database when it is imported. The configuration under
// test is the real one; only the store behind it is in memory.
const { store } = vi.hoisted(() => {
	process.env.BETTER_AUTH_BASE_URL = "http://localhost:3077";
	process.env.BETTER_AUTH_SECRET = "unit-test-value-Qm7xT2vLr9KpW4sZc8Yh";
	process.env.GOOGLE_CLIENT_ID = "test-client-id";
	process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
	return { store: {} as Record<string, Record<string, unknown>[]> };
});

vi.mock("../../db", () => ({ getDb: () => ({}) }));
vi.mock("better-auth/adapters/drizzle", () => ({
	drizzleAdapter: () => memoryAdapter(store),
}));

import { auth } from "../auth";

function cookiesOf(response: Response) {
	return response.headers
		.getSetCookie()
		.map((cookie) => cookie.split(";")[0])
		.join("; ");
}

function post(path: string, body: Row, cookie?: string) {
	return auth.handler(
		new Request(`${BASE_URL}/api/auth${path}`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				origin: BASE_URL,
				...(cookie ? { cookie } : {}),
			},
			body: JSON.stringify(body),
		}),
	);
}

async function sessionFor(cookie: string) {
	return auth.api.getSession({ headers: new Headers({ cookie }) });
}

function signUp(email: string) {
	return post("/sign-up/email", {
		email,
		password: "correct-horse-battery",
		name: "Ada",
	});
}

/** Answers Google's token endpoint with a profile, and refuses every other request. */
function stubGoogle(profile: { sub: string; email: string }) {
	const now = Math.floor(Date.now() / 1000);
	const part = (value: Row) =>
		Buffer.from(JSON.stringify(value)).toString("base64url");
	const idToken = [
		part({ alg: "RS256", kid: "test" }),
		part({
			iss: "https://accounts.google.com",
			aud: "test-client-id",
			iat: now,
			exp: now + 3600,
			name: "Ada",
			email_verified: true,
			...profile,
		}),
		"signature",
	].join(".");
	vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
		const url = input instanceof Request ? input.url : String(input);
		if (!url.startsWith("https://oauth2.googleapis.com/token")) {
			throw new Error(`Unexpected request to ${url}`);
		}
		return Response.json({
			access_token: "test-access-token",
			token_type: "Bearer",
			expires_in: 3600,
			id_token: idToken,
		});
	});
}

/** The flow the login page starts: ask for Google's URL, then return through the callback. */
async function signInWithGoogle(profile: { sub: string; email: string }) {
	stubGoogle(profile);
	const start = await post("/sign-in/social", {
		provider: "google",
		callbackURL: "/",
	});
	const { url } = (await start.json()) as { url: string };
	const state = new URL(url).searchParams.get("state");
	return auth.handler(
		new Request(
			`${BASE_URL}/api/auth/callback/google?code=test-code&state=${state}`,
			{ headers: { cookie: cookiesOf(start) } },
		),
	);
}

beforeEach(() => {
	vi.unstubAllGlobals();
	for (const model of ["user", "session", "account", "verification"]) {
		store[model] = [];
	}
});

describe("email and password sign-in", () => {
	it("opens a session on sign-up and on sign-in, and ends it on sign-out", async () => {
		const signedUp = await signUp("ada@example.com");
		expect(signedUp.status).toBe(200);
		expect((await sessionFor(cookiesOf(signedUp)))?.user.email).toBe(
			"ada@example.com",
		);

		const signedIn = await post("/sign-in/email", {
			email: "ada@example.com",
			password: "correct-horse-battery",
		});
		expect(signedIn.status).toBe(200);
		const cookie = cookiesOf(signedIn);
		expect((await sessionFor(cookie))?.user.email).toBe("ada@example.com");

		expect((await post("/sign-out", {}, cookie)).status).toBe(200);
		expect(await sessionFor(cookie)).toBeNull();
	});

	it("refuses a wrong password", async () => {
		await signUp("ada@example.com");
		const response = await post("/sign-in/email", {
			email: "ada@example.com",
			password: "not-the-password",
		});
		expect(response.status).toBe(401);
	});
});

describe("Google sign-in", () => {
	it("creates a user and opens a session for a new email", async () => {
		const response = await signInWithGoogle({
			sub: "google-1",
			email: "grace@example.com",
		});
		expect(response.headers.get("location")).toBe("/");
		expect((await sessionFor(cookiesOf(response)))?.user.email).toBe(
			"grace@example.com",
		);
	});

	it("signs a user in again through the Google account they already have", async () => {
		const profile = { sub: "google-1", email: "grace@example.com" };
		await signInWithGoogle(profile);
		const response = await signInWithGoogle(profile);
		expect(response.headers.get("location")).toBe("/");
		expect(await sessionFor(cookiesOf(response))).not.toBeNull();
		expect(store.user).toHaveLength(1);
		expect(store.account).toHaveLength(1);
	});

	it("does not link to a password account whose email is not verified", async () => {
		await signUp("ada@example.com");
		const response = await signInWithGoogle({
			sub: "google-1",
			email: "ada@example.com",
		});
		expect(response.headers.get("location")).toContain(
			"error=account_not_linked",
		);
		expect(await sessionFor(cookiesOf(response))).toBeNull();
		expect(store.account.map((account) => account.providerId)).toEqual([
			"credential",
		]);
		expect(store.user[0].emailVerified).toBe(false);
	});

	it("links to a password account whose email is verified", async () => {
		await signUp("ada@example.com");
		store.user[0].emailVerified = true;
		const response = await signInWithGoogle({
			sub: "google-1",
			email: "ada@example.com",
		});
		expect(response.headers.get("location")).toBe("/");
		expect(store.account.map((account) => account.providerId)).toEqual([
			"credential",
			"google",
		]);
	});
});
