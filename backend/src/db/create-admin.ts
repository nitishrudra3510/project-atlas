/**
 * Creates an admin user, or resets an existing admin's password, without any default credentials.
 *
 *   DATABASE_URL=... npm run admin:create -- --database <name> --email <email> --display-name "<name>" [--reset-password]
 *
 * The password is read from standard input: typed (hidden) at a prompt, or piped from a secret store.
 * It is never accepted as a command-line argument and is never logged.
 */
import { createInterface } from "node:readline";
import { z } from "zod";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, hashPassword } from "../auth/password.js";
import { pool } from "./pool.js";

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  return value && !value.startsWith("--") ? value : undefined;
}

async function readPassword(): Promise<string> {
  if (!process.stdin.isTTY) {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "");
  }
  const prompt = (question: string) =>
    new Promise<string>((resolve) => {
      const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
      const output = rl as unknown as { _writeToOutput: (text: string) => void };
      process.stdout.write(question);
      output._writeToOutput = () => undefined; // hide typed characters
      rl.question("", (answer) => {
        rl.close();
        process.stdout.write("\n");
        resolve(answer);
      });
    });
  const first = await prompt("Password: ");
  const second = await prompt("Repeat password: ");
  if (first !== second) throw new Error("Passwords do not match.");
  return first;
}

async function main() {
  const database = argument("--database");
  const resetPassword = process.argv.includes("--reset-password");
  const input = z
    .object({
      email: z.string().trim().toLowerCase().pipe(z.email()),
      displayName: z.string().trim().min(1).max(200),
    })
    .parse({ email: argument("--email"), displayName: argument("--display-name") ?? (resetPassword ? "unchanged" : undefined) });
  if (!database) throw new Error("Pass --database <name>: the command runs only when it matches current_database().");

  const current = await pool.query<{ name: string }>("SELECT current_database() AS name");
  if (current.rows[0]?.name !== database) {
    throw new Error(`Connected to '${current.rows[0]?.name}', expected '${database}'. Nothing was changed.`);
  }

  const password = await readPassword();
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    throw new Error(`The password must be ${PASSWORD_MIN_LENGTH}-${PASSWORD_MAX_LENGTH} characters.`);
  }
  const passwordHash = await hashPassword(password);

  if (resetPassword) {
    const result = await pool.query("UPDATE admin_users SET password_hash = $2 WHERE email = $1 RETURNING id", [input.email, passwordHash]);
    if (!result.rowCount) throw new Error(`No admin user with e-mail ${input.email}.`);
    process.stdout.write(`Password reset for ${input.email}; existing access tokens are revoked.\n`);
    return;
  }
  const result = await pool.query<{ id: string }>(
    "INSERT INTO admin_users (email, password_hash, display_name) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING id",
    [input.email, passwordHash, input.displayName],
  );
  if (!result.rowCount) throw new Error(`An admin user with e-mail ${input.email} already exists; use --reset-password to change it.`);
  process.stdout.write(`Created admin ${input.email} (${result.rows[0]!.id}) in ${database}.\n`);
}

try {
  await main();
} catch (error) {
  process.stderr.write(`${error instanceof z.ZodError ? "Invalid --email or --display-name." : (error as Error).message}\n`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
