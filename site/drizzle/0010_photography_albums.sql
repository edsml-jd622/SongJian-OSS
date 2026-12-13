-- Existing photographs become one album. Visibility and image bytes stay intact.
INSERT INTO photography_settings(id,value) VALUES('main','{"title":"松间","subtitle":"PHOTOGRAPHY","intro":"","heroPhotoId":null,"heroVideoId":null,"series":[]}') ON CONFLICT(id) DO NOTHING;
--> statement-breakpoint
UPDATE photography_settings SET value=json_set(value,'$.series',json_insert(
 COALESCE((SELECT json_group_array(json(json_set(j.value,'$.photoIds',json('[]'),'$.coverId',NULL))) FROM json_each(photography_settings.value,'$.series') j WHERE json_extract(j.value,'$.id')!='00000000-0000-4000-8000-000000000010'),json('[]')),
 '$[#]',json_object('id','00000000-0000-4000-8000-000000000010','title','日常','subtitle','','intro','','group','series','published',json('true'),'coverId',NULL,'videoId',NULL,'photoIds',json((SELECT json_group_array(id) FROM (SELECT id FROM records WHERE kind='photo' AND image_id IS NOT NULL ORDER BY date,created_at,id))))
)) WHERE id='main';
--> statement-breakpoint
WITH numbered AS (SELECT id,ROW_NUMBER() OVER (ORDER BY date,created_at,id) AS n FROM records WHERE kind='photo')
UPDATE records SET title=printf('%06d',(SELECT n FROM numbered WHERE numbered.id=records.id)),status='已完成',detail=json_remove(detail,'$.category','$.tags') WHERE kind='photo';
