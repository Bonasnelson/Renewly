// The stand-in for the calendar link. The real database keeps only a hash of the secret.
import { randomUUID } from "node:crypto";

const secrets = new Map(); // secret -> user

const revoke = (user) => {
  for (const [secret, owner] of secrets) if (owner === user) secrets.delete(secret);
  delete user.feedMadeAt;
};

export function answerFeed(user, method, path, body) {
  if (path === "/rest/v1/rpc/read_feed") {
    const owner = secrets.get(body.p_secret);
    return [200, owner ? { language: owner.profile.language, entries: [] } : null];
  }
  if (!user || !/feed_link/.test(path)) return undefined;

  if (path === "/rest/v1/feed_links") return [200, user.feedMadeAt ? [{ created_at: user.feedMadeAt }] : []];
  if (path === "/rest/v1/rpc/create_feed_link") {
    revoke(user);
    // Two, like the database: 64 characters.
    const secret = (randomUUID() + randomUUID()).replaceAll("-", "");
    secrets.set(secret, user);
    user.feedMadeAt = new Date().toISOString();
    return [200, secret];
  }
  if (path === "/rest/v1/rpc/remove_feed_link") {
    revoke(user);
    return [204];
  }
  return undefined;
}
