-- =====================================================================
--  Aqiq Tech POS  —  04_sample_data.sql
--  load_sample_menu(business_id): fills an empty business with a small
--  sample menu, add-ons, a combo, inventory and recipes so the cashier
--  screen can be tested. Prices are SAMPLES — change them in the back office.
-- =====================================================================

create or replace function public.load_sample_menu(p_business_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  b uuid := p_business_id; v_branch uuid;
  c_main uuid; c_sides uuid; c_drinks uuid; c_combos uuid;
  p_tacos uuid; p_burger uuid; p_fries uuid; p_cola uuid; p_water uuid; p_combo uuid;
  a_tomato uuid; a_onion uuid; a_jalap uuid; a_cheese uuid;
  i_bun uuid; i_patty uuid; i_chicken uuid; i_tortilla uuid; i_fries uuid; i_cheese uuid; i_cola uuid; i_water uuid;
begin
  perform require_member(b, array['owner']);
  if exists (select 1 from products where business_id = b) then
    raise exception 'This business already has products';
  end if;
  select id into v_branch from branches where business_id = b and is_main;

  insert into categories(business_id,name,name_ar,sort_order) values (b,'Main','الوجبات',1) returning id into c_main;
  insert into categories(business_id,name,name_ar,sort_order) values (b,'Sides','الإضافات الجانبية',2) returning id into c_sides;
  insert into categories(business_id,name,name_ar,sort_order) values (b,'Drinks','المشروبات',3) returning id into c_drinks;
  insert into categories(business_id,name,name_ar,sort_order) values (b,'Combos','الوجبات المجمعة',4) returning id into c_combos;

  insert into products(business_id,category_id,name,name_ar,price,calories,sort_order)
    values (b,c_main,'French Tacos','فرنش تاكو',25,850,1) returning id into p_tacos;
  insert into products(business_id,category_id,name,name_ar,price,calories,sort_order)
    values (b,c_main,'Beef Burger','برجر لحم',22,650,2) returning id into p_burger;
  insert into products(business_id,category_id,name,name_ar,price,calories,sort_order)
    values (b,c_sides,'French Fries','بطاطس',8,320,1) returning id into p_fries;
  insert into products(business_id,category_id,name,name_ar,price,calories,sort_order)
    values (b,c_drinks,'Cola','كولا',4,140,1) returning id into p_cola;
  insert into products(business_id,category_id,name,name_ar,price,calories,sort_order)
    values (b,c_drinks,'Water','ماء',2,0,2) returning id into p_water;
  insert into products(business_id,category_id,name,name_ar,price,calories,is_combo,sort_order)
    values (b,c_combos,'Burger Combo','وجبة برجر',30,1110,true,1) returning id into p_combo;

  insert into combo_items(business_id,combo_product_id,item_product_id,qty) values
    (b,p_combo,p_burger,1),(b,p_combo,p_fries,1),(b,p_combo,p_cola,1);

  insert into addon_options(business_id,name,name_ar,price) values (b,'Tomato','طماطم',0)   returning id into a_tomato;
  insert into addon_options(business_id,name,name_ar,price) values (b,'Onion','بصل',0)      returning id into a_onion;
  insert into addon_options(business_id,name,name_ar,price) values (b,'Jalapeño','هالابينو',1) returning id into a_jalap;
  insert into addon_options(business_id,name,name_ar,price) values (b,'Extra cheese','جبن إضافي',3) returning id into a_cheese;

  insert into product_addons(business_id,product_id,addon_id) values
    (b,p_burger,a_tomato),(b,p_burger,a_onion),(b,p_burger,a_jalap),(b,p_burger,a_cheese),
    (b,p_tacos,a_jalap),(b,p_tacos,a_cheese),
    (b,p_combo,a_tomato),(b,p_combo,a_onion),(b,p_combo,a_jalap),(b,p_combo,a_cheese);

  insert into inventory_items(business_id,name,name_ar,brand,unit,low_stock_threshold)
    values (b,'Burger buns','خبز برجر',null,'pcs',10) returning id into i_bun;
  insert into inventory_items(business_id,name,name_ar,brand,unit,low_stock_threshold)
    values (b,'Beef patty','قطعة لحم',null,'pcs',10) returning id into i_patty;
  insert into inventory_items(business_id,name,name_ar,brand,unit,low_stock_threshold)
    values (b,'Chicken breast','صدر دجاج',null,'kg',2) returning id into i_chicken;
  insert into inventory_items(business_id,name,name_ar,brand,unit,low_stock_threshold)
    values (b,'Tortilla','خبز تورتيلا',null,'pcs',15) returning id into i_tortilla;
  insert into inventory_items(business_id,name,name_ar,brand,unit,low_stock_threshold)
    values (b,'French fries','بطاطس مجمدة','Americana','kg',3) returning id into i_fries;
  insert into inventory_items(business_id,name,name_ar,brand,unit,low_stock_threshold)
    values (b,'American cheese','جبن أمريكي',null,'slice',20) returning id into i_cheese;
  insert into inventory_items(business_id,name,name_ar,brand,unit,low_stock_threshold)
    values (b,'Cola can','علبة كولا',null,'pcs',12) returning id into i_cola;
  insert into inventory_items(business_id,name,name_ar,brand,unit,low_stock_threshold)
    values (b,'Water bottle','قارورة ماء',null,'pcs',12) returning id into i_water;

  insert into recipes(business_id,product_id,inventory_item_id,qty) values
    (b,p_burger,i_bun,1),(b,p_burger,i_patty,1),(b,p_burger,i_cheese,1),
    (b,p_tacos,i_tortilla,1),(b,p_tacos,i_chicken,0.2),(b,p_tacos,i_cheese,2),
    (b,p_fries,i_fries,0.15),
    (b,p_cola,i_cola,1),(b,p_water,i_water,1);
  insert into addon_recipes(business_id,addon_id,inventory_item_id,qty) values (b,a_cheese,i_cheese,1);

  -- opening stock at the main branch (recorded as an adjustment)
  perform move_stock(b, v_branch, i_bun, 30, 'adjustment');
  perform move_stock(b, v_branch, i_patty, 30, 'adjustment');
  perform move_stock(b, v_branch, i_chicken, 8, 'adjustment');
  perform move_stock(b, v_branch, i_tortilla, 40, 'adjustment');
  perform move_stock(b, v_branch, i_fries, 10, 'adjustment');
  perform move_stock(b, v_branch, i_cheese, 60, 'adjustment');
  perform move_stock(b, v_branch, i_cola, 48, 'adjustment');
  perform move_stock(b, v_branch, i_water, 48, 'adjustment');
end;
$$;

revoke execute on function public.load_sample_menu(uuid) from public, anon;
grant  execute on function public.load_sample_menu(uuid) to authenticated;
