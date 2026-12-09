CREATE UNIQUE INDEX "approvals_one_correction" ON "approvals" USING btree ("supersedes_id") WHERE supersedes_id is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "estimates_one_correction" ON "estimates" USING btree ("supersedes_id") WHERE supersedes_id is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "handovers_one_correction" ON "handovers" USING btree ("supersedes_id") WHERE supersedes_id is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "inspections_one_correction" ON "inspections" USING btree ("supersedes_id") WHERE supersedes_id is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "repair_entries_one_correction" ON "repair_entries" USING btree ("supersedes_id") WHERE supersedes_id is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "test_results_one_correction" ON "test_results" USING btree ("supersedes_id") WHERE supersedes_id is not null;