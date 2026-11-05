CREATE TABLE "starboard_messages" (
	"original_message_id" bigint PRIMARY KEY NOT NULL,
	"original_channel_id" bigint NOT NULL,
	"starboard_message_id" bigint NOT NULL,
	"starboard_channel_id" bigint NOT NULL,
	"guild_id" bigint NOT NULL,
	"last_emoji" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
