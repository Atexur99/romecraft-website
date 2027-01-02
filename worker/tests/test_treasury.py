import sqlite3, pathlib, unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
class Treasury(unittest.TestCase):
 def setUp(self):
  self.db=sqlite3.connect(":memory:")
  self.db.execute("PRAGMA foreign_keys=ON")
  for name in ["0003_staff_accounts.sql","0014_treasury_foundation.sql"]:
   self.db.executescript((ROOT/"migrations"/name).read_text())
  self.db.execute("INSERT INTO staff_accounts(username,password_hash,salt,iterations,role) VALUES('legacy','x','x',100000,'admin')")
  self.db.execute("INSERT INTO treasury_expenses(id,vendor,reference,description,category,amount_cents,due_date,actor) VALUES('e','Vendor','1','Private','Hosting',2700,'2027-01-19','Owner')")
  for i in ['c','d']:
   self.db.execute("INSERT INTO treasury_campaigns(id,title,category,description,outcome,target_cents,actor) VALUES(?, 'Goal','Infrastructure','Public','Outcome',5000,'Owner')",(i,))
 def alloc(self,i,c,amount):
  self.db.execute("INSERT INTO treasury_allocations(id,expense_id,campaign_id,amount_cents,actor) VALUES(?,'e',?,?,'Finance')",(i,c,amount))
 def test_legacy_permissions(self):
  self.assertEqual(self.db.execute("SELECT operations_access,treasury_access FROM staff_accounts").fetchone(),(1,0))
 def test_allocation_cap(self):
  self.alloc('a','c',2000)
  with self.assertRaises(sqlite3.IntegrityError): self.alloc('b','d',701)
  self.alloc('b','d',700)
  self.assertEqual(self.db.execute("SELECT SUM(amount_cents) FROM treasury_allocations").fetchone()[0],2700)
 def test_duplicate_and_negative(self):
  self.alloc('a','c',100)
  with self.assertRaises(sqlite3.IntegrityError): self.alloc('b','c',100)
  with self.assertRaises(sqlite3.IntegrityError): self.alloc('z','d',-1)
  with self.assertRaises(sqlite3.IntegrityError): self.db.execute("INSERT INTO treasury_expenses SELECT 'e2',vendor,reference,description,category,amount_cents,due_date,period_start,period_end,recurring_monthly,actor,created_at FROM treasury_expenses")
 def test_published_allocation_block_and_audit(self):
  self.alloc('a','c',100)
  self.db.execute("UPDATE treasury_campaigns SET status='published',actor='Finance' WHERE id='c'")
  with self.assertRaises(sqlite3.IntegrityError): self.alloc('b','c',100)
  self.assertEqual(self.db.execute("SELECT action FROM treasury_audit ORDER BY id DESC LIMIT 1").fetchone()[0],"campaign.status")
if __name__=="__main__": unittest.main()
