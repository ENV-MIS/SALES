/**
 * SALES STUDIO - web page entry for the new design.
 *
 * This file only chooses the page to show. All data code (CONFIG, getSalesData,
 * getGoodsReturnData, refreshAll and the rest) stays in Code.gs.
 *
 *   Web app link              -> Index2.html (new design, "Sales Studio")
 *   Web app link + ?view=old  -> Index.html  (old design)
 *
 * IMPORTANT
 * - Apps Script puts all .gs files in one shared scope. This doGet replaces the doGet
 *   in Code.gs, because Code2.gs loads after Code.gs. Keep Code2.gs below Code.gs
 *   in the Files list.
 * - Do not copy CONFIG or any other name from Code.gs into this file. The same
 *   const name in two .gs files stops the project with
 *   "Identifier ... has already been declared".
 */
function doGet(e) {
  const view = String((e && e.parameter && e.parameter.view) || '').toLowerCase();
  const old = view === 'old';
  return HtmlService.createHtmlOutputFromFile(old ? 'Index' : 'Index2')
    .setTitle(old ? 'Sales and Returns Dashboard' : 'Sales Studio')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
