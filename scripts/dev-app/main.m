// LaunchServices owns this small, separately signed development app. Its
// child retains the existing Seatbelt boundary; no production app is loaded.
#import <Foundation/Foundation.h>
#import <ApplicationServices/ApplicationServices.h>
#include <unistd.h>

int main(int argc, const char *argv[]) {
  @autoreleasepool {
    NSBundle *bundle = NSBundle.mainBundle;
    NSDictionary *config = [NSJSONSerialization JSONObjectWithData:[NSData dataWithContentsOfFile:[bundle pathForResource:@"launch" ofType:@"json"]] options:0 error:nil];
    NSString *project = config[@"project"], *node = config[@"node"];
    if (!project || !node) return 2;
    NSString *root = [[project stringByDeletingLastPathComponent] stringByAppendingPathComponent:@"sandbox"];
    NSString *logs = [root stringByAppendingPathComponent:@"logs"];
    NSMutableArray *arguments = [NSMutableArray arrayWithObjects:[project stringByAppendingPathComponent:@"scripts/launch-isolated.cjs"], @"--from-dev-app", @"--outer-sandbox-only", nil];
    NSString *token = nil;
    for (int i = 1; i < argc; i++) {
      NSString *arg = @(argv[i]);
      if ([arg hasPrefix:@"--launch-token="]) token = [arg substringFromIndex:15];
      else if ([arg isEqual:@"--hardware-media-keys"] || [arg isEqual:@"--media-key-probe"] || [arg isEqual:@"--smoke"] ||
               [@[@"--test=all", @"--test=menubar", @"--test=playback", @"--test=flac", @"--test=startup"] containsObject:arg]) [arguments addObject:arg];
      else return 2;
    }
    if (![[NSUUID alloc] initWithUUIDString:token]) return 2;
    [[NSFileManager defaultManager] createDirectoryAtPath:logs withIntermediateDirectories:YES attributes:nil error:nil];
    NSDictionary *identity = @{ @"token":token, @"pid":@(getpid()), @"bundleId":bundle.bundleIdentifier,
      @"bundlePath":bundle.bundlePath, @"executablePath":bundle.executablePath,
      @"accessibilityTrustedBeforeSandbox":@(AXIsProcessTrusted()), @"launchServices":@YES };
    [[NSJSONSerialization dataWithJSONObject:identity options:NSJSONWritingPrettyPrinted error:nil] writeToFile:[logs stringByAppendingPathComponent:@"dev-app-identity.json"] atomically:YES];
    NSString *console = [logs stringByAppendingPathComponent:@"dev-app-console.log"];
    [[NSData data] writeToFile:console atomically:YES];
    NSFileHandle *output = [NSFileHandle fileHandleForWritingAtPath:console];
    NSTask *task = [NSTask new];
    task.executableURL = [NSURL fileURLWithPath:node];
    task.arguments = arguments;
    task.currentDirectoryURL = [NSURL fileURLWithPath:project];
    task.standardOutput = output; task.standardError = output;
    // Do not inherit shell secrets or any saved hardware-key opt-in.
    NSMutableDictionary *environment = [NSMutableDictionary dictionary];
    for (NSString *key in @[@"PATH", @"HOME", @"USER", @"LOGNAME", @"LANG", @"SHELL"]) {
      NSString *value = NSProcessInfo.processInfo.environment[key]; if (value) environment[key] = value;
    }
    environment[@"LOKAL_DEV_APP_TOKEN"] = token;
    task.environment = environment;
    NSError *error = nil;
    int status = 2;
    if ([task launchAndReturnError:&error]) { [task waitUntilExit]; status = task.terminationStatus; }
    NSDictionary *result = @{ @"token":token, @"exitCode":@(status), @"error":error.localizedDescription ?: @"" };
    [[NSJSONSerialization dataWithJSONObject:result options:NSJSONWritingPrettyPrinted error:nil] writeToFile:[logs stringByAppendingPathComponent:@"dev-app-result.json"] atomically:YES];
    [output closeFile];
    return status;
  }
}
