// Only the local macOS package has a separate Electron runtime. Replace this
// launcher in place so Finder, the CLI and automation track the same process.
#include <libgen.h>
#include <limits.h>
#include <mach-o/dyld.h>
#include <stdio.h>
#include <unistd.h>

int main(int argc, char **argv) {
    char executable[PATH_MAX], runtime[PATH_MAX];
    uint32_t size = sizeof(executable);
    if (_NSGetExecutablePath(executable, &size) != 0) return 1;
    int length = snprintf(runtime, sizeof(runtime),
                          "%s/../Frameworks/GT Page.app/Contents/MacOS/GT Page",
                          dirname(executable));
    if (length < 0 || length >= sizeof(runtime)) return 1;
    argv[0] = runtime;
    execv(runtime, argv);
    perror("Could not open the GT Page development runtime");
    return 1;
}
