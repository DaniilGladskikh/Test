import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { anonymous, username } from "better-auth/plugins";
import { db } from "./db";

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
  },
  plugins: [
    // вход по логину и паролю
    username({
      minUsernameLength: 3,
      maxUsernameLength: 20,
    }),
    // гостевой вход: случайный id и сессия без регистрации
    anonymous(),
  ],
});
