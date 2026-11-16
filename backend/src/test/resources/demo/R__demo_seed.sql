-- Disposable demo only. Never enable this location on a real database.
INSERT INTO customer(id,customer_no,name) VALUES (1,'C-001','演示客户');
INSERT INTO contract(id,contract_no,customer_id,name,amount) VALUES (1,'CT-001',1,'演示合同',15000.00);
INSERT INTO receivable(id,receivable_no,contract_id,amount,due_date) VALUES
(1,'AR-001',1,10000.00,DATE_ADD(CURRENT_DATE,INTERVAL 30 DAY)),
(2,'AR-002',1,5000.00,DATE_ADD(CURRENT_DATE,INTERVAL 60 DAY));
