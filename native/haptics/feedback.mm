#import <AppKit/AppKit.h>
#include <node_api.h>
static bool detected=false,enabled=false;static id monitor;
// Pressure delivery is opt-in for views. No device registry guesses or private APIs.
static void PreparePressure(){for(NSWindow *window in NSApp.windows){
 if(!window.contentView.pressureConfiguration)window.contentView.pressureConfiguration=[[NSPressureConfiguration alloc] initWithPressureBehavior:NSPressureBehaviorPrimaryDeepClick];
}}
static napi_value Status(napi_env e,napi_callback_info i){PreparePressure();napi_value o,v;napi_create_object(e,&o);napi_get_boolean(e,detected,&v);napi_set_named_property(e,o,"detected",v);napi_get_boolean(e,enabled,&v);napi_set_named_property(e,o,"enabled",v);return o;}
static napi_value Enable(napi_env e,napi_callback_info i){size_t n=1;napi_value v;napi_get_cb_info(e,i,&n,&v,0,0);bool b=false;if(n)napi_get_value_bool(e,v,&b);enabled=b;return Status(e,i);}
static napi_value Pulse(napi_env e,napi_callback_info i){
 if(enabled&&!detected)PreparePressure();
 bool requested=detected&&enabled;
 if(requested)[[NSHapticFeedbackManager defaultPerformer] performFeedbackPattern:NSHapticFeedbackPatternAlignment performanceTime:NSHapticFeedbackPerformanceTimeNow];
 napi_value result;napi_get_boolean(e,requested,&result);return result;
}
static napi_value Init(napi_env e,napi_value exports){monitor=[NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskPressure handler:^NSEvent*(NSEvent*event){if(event.stage>0)detected=true;return event;}];napi_property_descriptor props[]={{"status",0,Status,0,0,0,napi_default,0},{"enable",0,Enable,0,0,0,napi_default,0},{"pulse",0,Pulse,0,0,0,napi_default,0}};napi_define_properties(e,exports,3,props);return exports;}
NAPI_MODULE(NODE_GYP_MODULE_NAME,Init)
