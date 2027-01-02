-- Additive; apply before deploying Worker. Existing staff retain operations access.
ALTER TABLE staff_accounts ADD COLUMN department TEXT NOT NULL DEFAULT '';
ALTER TABLE staff_accounts ADD COLUMN position TEXT NOT NULL DEFAULT '';
ALTER TABLE staff_accounts ADD COLUMN treasury_access INTEGER NOT NULL DEFAULT 0 CHECK(treasury_access IN (0,1));
ALTER TABLE staff_accounts ADD COLUMN operations_access INTEGER NOT NULL DEFAULT 1 CHECK(operations_access IN (0,1));
CREATE TABLE treasury_expenses (
 id TEXT PRIMARY KEY, vendor TEXT NOT NULL COLLATE NOCASE, reference TEXT NOT NULL COLLATE NOCASE, description TEXT NOT NULL,
 category TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents BETWEEN 1 AND 100000000),
 due_date TEXT NOT NULL, period_start TEXT, period_end TEXT, recurring_monthly INTEGER NOT NULL DEFAULT 0 CHECK(recurring_monthly IN (0,1)),
 actor TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(vendor,reference)
);
CREATE TABLE treasury_campaigns (
 id TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL, outcome TEXT NOT NULL,
 target_cents INTEGER NOT NULL CHECK(typeof(target_cents)='integer' AND target_cents BETWEEN 1 AND 100000000),
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published','paused','completed','archived')),
 actor TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE treasury_allocations (
 id TEXT PRIMARY KEY, expense_id TEXT NOT NULL REFERENCES treasury_expenses(id), campaign_id TEXT NOT NULL REFERENCES treasury_campaigns(id),
 amount_cents INTEGER NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents BETWEEN 1 AND 100000000),
 actor TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(expense_id,campaign_id)
);
CREATE TABLE treasury_audit (
 id INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL, action TEXT NOT NULL, record_id TEXT NOT NULL,
 details TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER treasury_allocation_guard BEFORE INSERT ON treasury_allocations BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM treasury_expenses WHERE id=NEW.expense_id) OR NOT EXISTS(SELECT 1 FROM treasury_campaigns WHERE id=NEW.campaign_id AND status='draft') THEN RAISE(ABORT,'Expense or draft campaign not found') END;
 SELECT CASE WHEN NEW.amount_cents + COALESCE((SELECT SUM(amount_cents) FROM treasury_allocations WHERE expense_id=NEW.expense_id),0) > (SELECT amount_cents FROM treasury_expenses WHERE id=NEW.expense_id) THEN RAISE(ABORT,'Expense overallocated') END;
 SELECT CASE WHEN NEW.amount_cents + COALESCE((SELECT SUM(amount_cents) FROM treasury_allocations WHERE campaign_id=NEW.campaign_id),0) > (SELECT target_cents FROM treasury_campaigns WHERE id=NEW.campaign_id) THEN RAISE(ABORT,'Campaign target exceeded') END;
END;
CREATE TRIGGER treasury_expense_audit AFTER INSERT ON treasury_expenses BEGIN
 INSERT INTO treasury_audit(actor,action,record_id) VALUES(NEW.actor,'expense.create',NEW.id);
END;
CREATE TRIGGER treasury_campaign_audit AFTER INSERT ON treasury_campaigns BEGIN
 INSERT INTO treasury_audit(actor,action,record_id) VALUES(NEW.actor,'campaign.create',NEW.id);
END;
CREATE TRIGGER treasury_allocation_audit AFTER INSERT ON treasury_allocations BEGIN
 INSERT INTO treasury_audit(actor,action,record_id,details) VALUES(NEW.actor,'allocation.create',NEW.id,NEW.expense_id||':'||NEW.campaign_id||':'||NEW.amount_cents);
END;
CREATE TRIGGER treasury_campaign_status_audit AFTER UPDATE OF status ON treasury_campaigns WHEN OLD.status<>NEW.status BEGIN
 INSERT INTO treasury_audit(actor,action,record_id,details) VALUES(NEW.actor,'campaign.status',NEW.id,OLD.status||' -> '||NEW.status);
END;
