/*
  建立諮商系統的測試資料庫（交給 DBA 在正式資料庫所在的 SQL Server 以 sysadmin 執行，SQL Server 2014 相容）

  - 只建立空資料庫並授權；資料表、檢視、預存程序由 npm run test:db:setup 建立
  - 測試會清空這個資料庫的資料表，請勿放入正式資料
  - 授權給程式目前使用的登入帳號（與 .env 的 DB_USER 相同），
    這樣預存程序經由連結伺服器查教務資料時，沿用相同的登入對應
  - 執行前把 <DB_USER> 換成 .env 裡 DB_USER 的帳號
*/

IF DB_ID(N'Counseling_test') IS NULL
BEGIN
    CREATE DATABASE [Counseling_test];
END
GO

-- 與正式庫相同的定序，避免中文排序與比對結果不同
-- （若正式庫定序不同，請改成 SELECT DATABASEPROPERTYEX('Counseling', 'Collation') 查到的值）
ALTER DATABASE [Counseling_test] COLLATE Chinese_Taiwan_Stroke_CI_AS;
GO

-- 測試庫不需要完整復原模式
ALTER DATABASE [Counseling_test] SET RECOVERY SIMPLE;
GO

USE [Counseling_test];
GO

IF DATABASE_PRINCIPAL_ID(N'<DB_USER>') IS NULL
BEGIN
    CREATE USER [<DB_USER>] FOR LOGIN [<DB_USER>];
END
GO

-- 需要建立資料表、索引、檢視與預存程序
ALTER ROLE [db_owner] ADD MEMBER [<DB_USER>];
GO
