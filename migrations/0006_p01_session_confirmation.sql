ALTER TABLE `sessions` ADD `confirmation_key` text DEFAULT '' NOT NULL;
--> statement-breakpoint
UPDATE `sessions` SET `confirmation_key` = lower(hex(randomblob(32)));
--> statement-breakpoint
CREATE TRIGGER `sessions_generate_confirmation_key`
AFTER INSERT ON `sessions`
WHEN NEW.`confirmation_key` = ''
BEGIN
  UPDATE `sessions` SET `confirmation_key` = lower(hex(randomblob(32))) WHERE `token_hash` = NEW.`token_hash`;
END;
