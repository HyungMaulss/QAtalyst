-- QAtalyst · menu Load test (publik). Aman dijalankan ulang.
insert into menus (key, label, route, sort, roles) values ('load', 'Load test', '/load', 25, '{guest,user,admin}')
on conflict (key) do nothing;
