// Correct only a meal slot followed by an explicit eating report.
export function correctSpokenMeal(text: string) {
 return text.replace(/^((?:请)?(?:帮我|给我)?(?:弄|记|来|加)(?:一?个|一份)?\s*|(?:我\s*)?(?:(?:今天|今日|昨天|昨日|前天)的?)?\s*)家餐(?=[\s，,：:。]*(?:我\s*)?(?:吃了|喝了|吃的是|喝的是))/, '$1加餐');
}

export function spokenMealReport(text: string) {
 const corrected = correctSpokenMeal(text);
 const report = corrected.replace(/^(?:请)?(?:帮我|给我)(?:弄|记录|记|来|加)(?:一?个|一份)?\s*(?=加餐)/, '')
  .replace(/^((?:我\s*)?(?:(?:今天|今日|昨天|昨日|前天)的?)?加餐)[\s，,：:。]*(?:我\s*)?([吃喝])(?:了|的是)\s*/, '$1$2了');
 if (!/^(?:我\s*)?(?:(?:今天|今日|昨天|昨日|前天)的?)?加餐[吃喝]了/.test(report)) return text;
 if (/吗|么|热量|卡路里|合适|分析|估算|建议|够不够|怎么办|不舒服|不要记|别记/.test(report)) return '';
 return report.replace(/[。！!]+$/, '');
}
