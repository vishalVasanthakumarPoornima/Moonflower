// Test-only probe of the current Electron process. Never changes presentation.
#import <AppKit/AppKit.h>
#include <node_api.h>
static napi_value Read(napi_env env, napi_callback_info info) {
  napi_value value;
  napi_create_uint32(env, (uint32_t)[NSApp presentationOptions], &value);
  return value;
}
NAPI_MODULE_INIT() {
  napi_value fn;
  napi_create_function(env, "read", NAPI_AUTO_LENGTH, Read, nullptr, &fn);
  napi_set_named_property(env, exports, "read", fn);
  return exports;
}
