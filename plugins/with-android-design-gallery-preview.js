const fs = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

const MODULE_PATH = 'android/src/main/java/expo/modules/imagepicker/ImagePickerModule.kt';
const VERSION = '56.0.25';

function replaceOnce(source, target, replacement) {
  if (source.split(target).length !== 2) {
    throw new Error('Android gallery preview integration needs a new Expo Image Picker source review.');
  }
  return source.replace(target, replacement);
}

function addEarlyPreview(source, version) {
  if (version !== VERSION) throw new Error('Verify Android gallery previews before upgrading Expo Image Picker.');
  if (source.includes('Events("onDesignPickerPreview")')) {
    if (!source.includes('sendEvent("onDesignPickerPreview", preview)') ||
        !source.includes('AsyncFunction("launchDesignGalleryWithPreviewAsync")')) {
      throw new Error('Android gallery preview integration is incomplete.');
    }
    return source;
  }

  source = replaceOnce(source, '    Name(moduleName)', '    Name(moduleName)\n    Events("onDesignPickerPreview")');
  source = replaceOnce(source, '    AsyncFunction("getPendingResultAsync")', `    AsyncFunction("launchDesignGalleryWithPreviewAsync") Coroutine { options: ImagePickerOptions, requestId: String ->
      val contractOptions = options.toImageLibraryContractOptions()
      launchContract({ imageLibraryLauncher.launch(contractOptions) }, options, requestId)
    }

    AsyncFunction("getPendingResultAsync")`);
  source = replaceOnce(source, '    options: ImagePickerOptions\n  ): Any {', '    options: ImagePickerOptions,\n    previewRequestId: String? = null\n  ): Any {');
  return replaceOnce(source, '      var result = launchPicker(pickerLauncher)', `      var result = launchPicker(pickerLauncher)
      if (
        previewRequestId != null && options.allowsMultipleSelection && !options.allowsEditing &&
        result.data.isNotEmpty() && result.data.size <= options.selectionLimit &&
        result.data.all { (_, uri) -> uri.scheme == "content" }
      ) {
        val preview = android.os.Bundle().apply {
          putString("requestId", previewRequestId)
          putStringArrayList("images", ArrayList(result.data.map { (type, uri) ->
            if (type == MediaType.IMAGE) uri.toString() else ""
          }))
        }
        runCatching { sendEvent("onDesignPickerPreview", preview) }
      }`);
}

function withAndroidDesignGalleryPreview(config) {
  return withDangerousMod(config, ['android', async (modConfig) => {
    const manifest = require.resolve('expo-image-picker/package.json', {
      paths: [modConfig.modRequest.projectRoot],
    });
    const version = JSON.parse(fs.readFileSync(manifest, 'utf8')).version;
    const file = path.join(path.dirname(manifest), MODULE_PATH);
    const source = fs.readFileSync(file, 'utf8');
    const updated = addEarlyPreview(source, version);
    if (updated !== source) fs.writeFileSync(file, updated);
    return modConfig;
  }]);
}

module.exports = withAndroidDesignGalleryPreview;
module.exports.addEarlyPreview = addEarlyPreview;
module.exports.MODULE_PATH = MODULE_PATH;
