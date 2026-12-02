# ¿Dónde está la app?

**La carpeta del proyecto es `app/`**, aquí mismo:

```
/Users/miriamwow/Documents/Craft Anything/final-cut-pro-2/app
```

Dentro de esa carpeta:

| Qué | Dónde |
|---|---|
| Código fuente (todo el editor) | `app/src/` — `main.rs`, `app.rs`, `model.rs`, `timeline.rs`, `panels.rs`, `render.rs`, `media.rs`, `theme.rs` |
| Manifiesto y dependencias | `app/Cargo.toml`, `app/Cargo.lock` |
| Constantes y mecánicas | `app/MECHANICS.md`, `app/mechanics.json` |
| Script de compilación para Windows 11 | `app/build-windows.ps1` |
| Programa en ejecución en este Mac (desarrollo) | `app/target/debug/final-dog-pro` |
| Programa de Windows 11 que produce el script | `app/dist/final-dog-pro.exe` (se crea al ejecutar `build-windows.ps1` en un PC con Windows) |
| Captura de la ventana | `app/shots/shot-final.png` |

## Desde la propia app

Menú **Help → Where is the app?** (o **About Final Dog Pro**) muestra la ruta del programa en
ejecución y su carpeta, con un botón **Open folder** que abre el Explorador de Windows en esa
carpeta y otro **Copy path** que copia la ruta.

## Comprobar desde la consola

```
cd "/Users/miriamwow/Documents/Craft Anything/final-cut-pro-2/app"
cargo run                      # abre el editor
cargo run -- --selftest        # 16 comprobaciones, imprime PASS/FAIL
```

En un PC con Windows 11:

```
cd app
powershell -ExecutionPolicy Bypass -File .\build-windows.ps1
.\dist\final-dog-pro.exe
```
