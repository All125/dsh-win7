package main

import (
	"encoding/json"
	"os"
	"path/filepath"
)

// initProfile prepares the Desktop profile directory exactly as the
// upstream app-boot initProfile does: a package.json manifest carrying the
// web bundle list, an empty user patch layer, and the hoisted-linker
// workspace file. Content mirrors PROFILE_TEMPLATES.web from
// packages/boot/app-boot/src/profile.ts so the upstream loader accepts it
// unchanged.
func initProfile(dir string) error {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	manifestPath := filepath.Join(dir, "package.json")
	if _, err := os.Stat(manifestPath); os.IsNotExist(err) {
		manifest := map[string]any{
			"name":         "dsh-profile-" + filepath.Base(dir),
			"private":      true,
			"dependencies": map[string]any{},
			"dsh": map[string]any{
				"profile": map[string]any{
					"bundles": []string{
						"@deepseek-ai/dsh-base",
						"@deepseek-ai/dsh-web-app",
					},
				},
			},
		}
		encoded, err := json.MarshalIndent(manifest, "", "  ")
		if err != nil {
			return err
		}
		if err = atomicWrite(manifestPath, append(encoded, '\n')); err != nil {
			return err
		}
	}
	patchPath := filepath.Join(dir, "cordis.patch.yml")
	if _, err := os.Stat(patchPath); os.IsNotExist(err) {
		if err = atomicWrite(patchPath, []byte(patchTemplate)); err != nil {
			return err
		}
	}
	workspacePath := filepath.Join(dir, "pnpm-workspace.yaml")
	if _, err := os.Stat(workspacePath); os.IsNotExist(err) {
		if err = atomicWrite(workspacePath, []byte(workspaceTemplate)); err != nil {
			return err
		}
	}
	return nil
}

const patchTemplate = `# win7-portable profile layer (written on first launch):
# - hmr requires Node 22/24 module-loader internals this runtime lacks;
#   plugin changes take effect after a restart instead.
# - desktop product telemetry is disabled in this build.
- id: hmr
  disabled: true
- id: desktop-product-telemetry
  disabled: true
- id: product-analytics
  disabled: true
`

const workspaceTemplate = `packages:
  - .

nodeLinker: hoisted
autoInstallPeers: false
`

// atomicWrite writes through a temporary file in the same directory so an
// interrupted first run never leaves a torn profile file behind.
func atomicWrite(path string, content []byte) error {
	f, err := os.CreateTemp(filepath.Dir(path), ".profile-*")
	if err != nil {
		return err
	}
	name := f.Name()
	defer os.Remove(name)
	if _, err = f.Write(content); err != nil {
		f.Close()
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	return os.Rename(name, path)
}
