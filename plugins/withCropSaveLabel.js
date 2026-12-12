// The crop screen (from the photo picker) labels its done button "Crop". Inside a crop screen that reads
// oddly, so Orbit renames it "Save": an app's own text replaces the library's text with the same name.
const { withStringsXml, AndroidConfig } = require('@expo/config-plugins');

module.exports = function withCropSaveLabel(config) {
  return withStringsXml(config, (cfg) => {
    cfg.modResults = AndroidConfig.Strings.setStringItem(
      [{ $: { name: 'crop_image_menu_crop', translatable: 'false' }, _: 'Save' }],
      cfg.modResults
    );
    return cfg;
  });
};
