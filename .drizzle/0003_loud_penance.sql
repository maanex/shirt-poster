CREATE TABLE "avatar_emojis" (
	"user_id" bigint PRIMARY KEY NOT NULL,
	"emoji_id" bigint NOT NULL,
	"avatar_hash" text NOT NULL,
	"last_used" timestamp with time zone DEFAULT now() NOT NULL
);
