# Backup v1 — versión con el Cobra Robot

Copia de seguridad de la versión anterior al cambio de personaje (el
Cobra Robot). Está dentro del código, en su propia carpeta, y no se usa en
tiempo de ejecución.

## Contenido

- `index.html`
- `src/` (escena, juego, menú, `src/robot/cobra.js`)
- `assets/characters/cobra/` (atlas de reposo/carrera, atlas de ataque y sombra)
- `PROJECT_MAP.md`

## Cómo revertir

Desde la raíz del proyecto:

```bash
python3 tools/restore_v1_robot.py
```

El script copia estos archivos sobre el proyecto, borra lo que solo usa el
personaje nuevo (`assets/characters/cat/`, `src/character/` si existe) y
avisa de los pasos siguientes: sincronizar `dist/` y desplegar otra vez.
