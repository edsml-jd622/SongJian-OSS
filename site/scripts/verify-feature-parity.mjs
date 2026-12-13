// Run from site/. Guards public-only features that must survive downstream merges.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const required = {
 'app/space/layout.tsx':['control-roles.css'],
 'components/media-library.tsx':['media-add-dialog','showModal()','CatalogSearch'],
 'components/meal-diary.tsx':['date!==today','date-today secondary'],
 'components/nutrition-coach.tsx':['meal-settings-row'],
 'components/member-controls.tsx':['ApiCostPanel','member-panel','role="switch"','usage?.monthly'],
 'components/catalog-choices.tsx':['food-source-chip','food-catalog-v1.json'],
 'app/api/foods/route.ts':['barcodeValid','world.openfoodfacts.org'],
 'lib/language-en.json':['Member','Daily limit','Meal settings'],
 'public/food-sources.txt':['食品药物管理署','USDA','ODbL'],
 'public/food-scan-LICENSE.txt':['Apache License'],
 'public/food-scan-error-LICENSE.txt':['MIT License'],
 'public/food-scan.js':['use strict']
};
for(const [file,patterns] of Object.entries(required)){
 const text=readFileSync(file,'utf8');
 for(const value of patterns)assert(text.includes(value),file+' missing '+value);
}
console.log('Feature, translation and attribution checks passed');
