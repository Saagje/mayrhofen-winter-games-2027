-- De back-up (service_role) moet alle tabellen kunnen lezen.
grant select on all tables in schema public to service_role;
alter default privileges in schema public grant select on tables to service_role;
