-- Helper schema. Never exposed through the Data API.
CREATE SCHEMA IF NOT EXISTS app;
--> statement-breakpoint
-- D24: new tables, sequences and functions are not reachable by the API roles unless granted explicitly.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA app REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
--> statement-breakpoint
-- D23: GraphQL would expose app tables.
DROP EXTENSION IF EXISTS pg_graphql;
--> statement-breakpoint
GRANT USAGE ON SCHEMA app TO authenticated;
