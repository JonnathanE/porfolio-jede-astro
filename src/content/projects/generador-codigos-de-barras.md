---
title: "Generador de Códigos de Barras"
summary: "Aplicación web para generar códigos de barras EAN-13 listos para imprenta, en PNG y EPS vectorial, de a uno o en lote desde Excel."
date: 2026-10-15
tag: "Personal"
category: "Full Stack"
role: "Requisitos, arquitectura, desarrollo y despliegue"
tech: ["python", "fastapi", "react", "typescript", "tailwind", "docker"]
images:
  - "../../assets/images/projects/generador-codigos-de-barras/01.webp"
  - "../../assets/images/projects/generador-codigos-de-barras/02.webp"
  - "../../assets/images/projects/generador-codigos-de-barras/03.webp"
  - "../../assets/images/projects/generador-codigos-de-barras/04.webp"
siteUrl: "https://barcode-generator-vert.vercel.app/"
repoUrl: "https://github.com/JonnathanE/barcode-generator"
---

Una empresa necesitaba códigos de barras EAN-13 para sus productos, pero las herramientas que tenía a mano entregaban imágenes de baja calidad o archivos "EPS" que en realidad eran un bitmap dentro. Para una imprenta eso no sirve: el código tiene que tener el tamaño físico exacto, conservar la zona de silencio y escalar sin pixelarse.

Así nació esta herramienta. Genera códigos EAN-13 con calidad de imprenta usando el motor open source BWIPP (Barcode Writer in Pure PostScript) con Ghostscript, de a uno con vista previa en vivo o cientos a la vez desde un Excel.

## Características

- Generación individual con vista previa en vivo y descarga en PNG o EPS vectorial
- Cálculo o verificación automática del dígito de control, con espacios y guiones ignorados
- Escala física (módulo de 0,33 mm; 1 = 100 % del tamaño GS1), altura real de barras en mm, DPI, colores y fondo transparente
- Advertencia de contraste para asegurar la lectura con escáneres
- Zona de silencio siempre incluida (11 módulos a la izquierda y 7 a la derecha)
- Generación en lote desde Excel: plantilla descargable, validación fila por fila y un ZIP con `png/`, `eps/` y `reporte.csv`
- EPS vectorial real: solo trazos, sin imágenes embebidas y con el texto convertido a contornos
- API REST pública documentada con Swagger, con límites de tamaño y de solicitudes

## Cómo lo trabajé: primero la especificación

Antes de escribir código redacté un `PLAN.md` con el contexto, el alcance del MVP, 23 requisitos funcionales y 26 no funcionales, la arquitectura, el contrato de la API y ocho fases de desarrollo, cada una con criterios de aceptación verificables.

La implementación la hice con Claude Code, fase por fase. Yo definí qué construir, las restricciones y las reglas que no se podían romper (nada en disco, EPS siempre vectorial, Ghostscript con `-dSAFER`), y cada fase se cerraba solo cuando sus criterios se cumplían con tests. El orden de las fases respondía al riesgo: la **Fase 1 fue un spike** para comprobar que el EPS vectorial era viable antes de construir nada más encima.

Con ese método, la versión 1.0.0 quedó lista en dos días intensos, con cada requisito trazado a un test automático, a una medición en producción o a ambos.

## Arquitectura

Es un monorepo con dos aplicaciones desplegadas por separado en planes gratuitos.

```mermaid
flowchart LR
    user([Usuario]) --> spa["SPA React 19<br/>Vercel"]
    spa -->|"REST · tipos desde OpenAPI"| api["API FastAPI<br/>Render · Docker"]
    api --> registry["Registro de<br/>simbologías"]
    registry --> renderer["Renderer"]
    renderer -->|"stdin / stdout"| gs["Ghostscript + BWIPP"]
    api --> excel["Lector de Excel<br/>openpyxl"]
    excel --> zip["ZIP en memoria"]
```

El **backend** es una API en Python 3.12 con FastAPI y Pydantic v2, organizada en capas: `domain` (reglas puras de EAN-13 y nombres de archivo), `symbologies` (cada código de barras como una clase), `services` (renderer, lector de Excel, lotes) y `api` (rutas y manejo de errores). Lo bloqueante, como llamar a Ghostscript, corre en un threadpool.

El **frontend** es una SPA en React 19 con TypeScript y Vite, con shadcn/ui, Tailwind CSS, react-hook-form con `zod/mini` y TanStack Query. Los tipos del cliente se generan desde el OpenAPI del backend con `openapi-typescript`, así que un cambio en la API rompe la compilación del frontend en lugar de fallar en producción.

### Diseñado para crecer

El MVP solo soporta EAN-13, pero la arquitectura está pensada para agregar EAN-8, UPC-A, Code 128 o QR sin tocar endpoints ni pantallas. Cada simbología implementa un protocolo y se registra con una línea.

```mermaid
classDiagram
    class Symbology {
        <<protocol>>
        id
        bwipp_name
        supported_formats
        normalize(raw)
        bwipp_options(options)
        extent(options)
    }
    class Ean13
    class SymbologyRegistry {
        register(symbology)
        get(id)
    }
    Symbology <|.. Ean13
    SymbologyRegistry o-- Symbology
```

El renderer solo conoce el protocolo, las rutas reciben la simbología como parámetro (`/api/v1/barcodes/{symbology}/render`) y el selector del frontend se llena desde `/api/v1/symbologies`.

### Lotes sin estado

El modo masivo funciona en dos pasos: primero se valida el Excel y se muestra un reporte por fila; después se genera el ZIP. Como el servidor no guarda nada entre peticiones, el segundo paso vuelve a recibir el archivo.

```mermaid
sequenceDiagram
    participant U as Usuario
    participant F as Frontend
    participant A as API
    U->>F: Sube el Excel
    F->>A: POST /batch/ean13/validate
    A-->>F: Reporte por fila (válidos, errores, duplicados)
    U->>F: Elige formatos y opciones
    F->>A: POST /batch/ean13/generate (mismo archivo)
    A-->>F: ZIP con png/, eps/ y reporte.csv
```

Así el backend puede escalar o reiniciarse en cualquier momento sin perder lotes a medio camino, algo importante en un plan gratuito con disco efímero.

## Decisiones técnicas

- **BWIPP en PostScript en vez de una librería que genera imágenes.** BWIPP es el motor de referencia para códigos de barras. Usarlo como PostScript, convertido con Ghostscript, permite sacar vectores reales con el tamaño físico exacto.
- **No usar `treepoem.generate_barcode`.** Llama a Ghostscript sin timeout, su `scale` es resolución y no tamaño físico, y devuelve una imagen de Pillow: guardarla como EPS embebe un bitmap. Del paquete solo uso el archivo `barcode.ps`.
- **Todo en memoria.** Render tiene disco efímero, así que nada se escribe en disco: entrada por stdin, salida por stdout y archivos en `BytesIO`. Un test con un *audit hook* de Python verifica que ninguna operación toque el disco.
- **Un contrato de errores único.** Todas las respuestas de error tienen la forma `{ "error": { "code", "message", "details" } }`, sin trazas internas.
- **Calidad exigida por el CI.** `mypy --strict`, ruff, pytest con cobertura mínima de 90 % en el dominio y 75 % global (el job falla si baja), `pip-audit` y una prueba de humo de la imagen Docker. El despliegue del backend solo ocurre si el CI pasa.

## Retos

### Un EPS que de verdad sea vectorial

Era el mayor riesgo del proyecto, por eso fue lo primero. La ruta obvia, `eps2write` de Ghostscript, no acepta varias páginas por stdout, y yo necesitaba generar muchos códigos en una sola llamada sin archivos temporales.

La solución fue generar con `ps2write`, que sí admite varias páginas, y separar el documento en un EPS por página, reemplazando en el prolog las dos banderas en las que difiere de `eps2write`. El resultado es idéntico a lo que produciría `eps2write`, con `%%BoundingBox` exacto y el texto convertido a contornos para que no dependa de fuentes instaladas. Lo verifiqué con Ghostscript 10.02, 10.05 y 10.06, y abriendo los archivos en un editor vectorial.

```mermaid
flowchart LR
    code["Código +<br/>opciones"] -->|"hex"| ps["Programa PostScript<br/>subconjunto de BWIPP"]
    ps -->|stdin| gs["Ghostscript<br/>-dSAFER · timeout"]
    gs -->|"ps2write"| split["Separar páginas<br/>prolog de eps2write"] --> eps[EPS vectorial]
    gs -->|"pnggray"| color["Pillow<br/>solo con colores"] --> png[PNG]
```

Los datos del usuario viajan codificados en hexadecimal, así no pueden alterar el programa PostScript.

### Barras irregulares en el PNG

Con ciertas combinaciones de escala y DPI, el ancho de un módulo no era un número entero de píxeles (por ejemplo, 1,95 px a 150 DPI). Las barras salían de anchos desiguales y los escáneres no podían leer el código. Lo resolví ajustando el módulo a píxeles enteros y desactivando el `inkspread` de BWIPP. Cada PNG que generan los tests se decodifica con `zxing-cpp` para confirmar que se puede leer.

### Rendimiento con 0,1 CPU

El plan gratuito de Render da una décima de CPU, y ahí todo se nota:

- **Subconjunto de BWIPP.** Interpretar la biblioteca completa (1 MB) costaba unos 10 s por llamada. Leyendo los metadatos `--REQUIRES` de BWIPP, solo envío los recursos que necesita la simbología: unos 56 KB para EAN-13.
- **Muchos códigos por proceso.** Arrancar Ghostscript y cargar BWIPP cuesta ~0,9 s, y dibujar un código ~0,1 s. Generar bloques de 100 códigos por proceso bajó un lote de 500 de **~17 minutos a ~36 s**.
- **ZIP rápido.** Los PNG se guardan sin recomprimir (ya están comprimidos) y los EPS con deflate nivel 1: cuatro veces más rápido a cambio de un archivo ~20 % más grande.

### Lo que Excel le hace a los números

Un EAN-13 tiene 13 dígitos, y Excel tiende a tratarlo como número: lo convierte a notación científica, pierde dígitos o borra los ceros iniciales. El lector detecta esos casos, normaliza enteros y flotantes, avisa cuando la notación científica ya perdió información y ofrece restaurar los ceros iniciales.

Antes de abrir el archivo, además, se valida por contenido: firma ZIP con `xl/workbook.xml` (rechaza `.xls` o textos renombrados), sin macros y con un límite contra bombas ZIP. Hay un Excel de prueba para cada caso: duplicados, filas vacías, nombres de archivo peligrosos, archivos que no son Excel y un lote de 500 filas.

### Un servidor que se duerme

Render apaga el servicio tras 15 minutos sin tráfico, y despertar tarda unos 22 s. En lugar de dejar que la primera petición falle, el frontend llama a `/health` al cargar, muestra «Iniciando servidor…» y habilita los botones cuando responde.

### Un servicio público sin autenticación

Sin usuarios, la protección tiene que venir de los límites: CORS solo para el dominio de Vercel (la app no arranca con `*` en producción), rate limit por IP real detrás del proxy de Render, tamaño de cada petición validado antes de leerla, presupuesto de píxeles para los PNG grandes y nombres de archivo del ZIP saneados. El `reporte.csv` está protegido contra inyección de fórmulas y los logs nunca registran códigos ni contenido de archivos; hay tests que lo comprueban.

## Resultados

Medido en producción (Render y Vercel, planes gratuitos):

| Medición | Resultado |
| --- | --- |
| Generar un código (servidor) | mediana de 0,74 s |
| Validar 500 filas | 0,6 s |
| Lote de 500 filas, PNG + EPS | 36,2 s |
| Cold start del backend | 22,5 s |
| Pico de memoria con 500 filas | 175 MB de 512 MB |
| Lighthouse móvil | Performance 90–93 · Accesibilidad 100 · Buenas prácticas 100 · SEO 100 |

En Performance, el arreglo con más impacto fue el *layout shift*: el encabezado cambiaba de alto al cargar la fuente web, y el CLS bajó de 0,33 a 0. Le siguió un bundle más chico, con `zod/mini` y el modo masivo cargado bajo demanda.

## Lo que aprendí

- **Atacar primero el mayor riesgo.** El spike del EPS vectorial definió toda la arquitectura del renderer; si hubiera fallado, el plan ya tenía una alternativa documentada.
- **Las restricciones diseñan.** Casi todas las decisiones de rendimiento y seguridad salieron de los límites del plan gratuito: 0,1 CPU, 512 MB de RAM, disco efímero y un servicio público.
- **Medir antes de optimizar.** Saber que arrancar Ghostscript costaba nueve veces más que dibujar un código llevó directo a la optimización que redujo un lote de 17 minutos a 36 segundos.
- **Especificar bien rinde más con IA.** Requisitos numerados, criterios de aceptación y reglas explícitas convirtieron a Claude Code en un implementador confiable; el trabajo de arquitectura fue decidir qué construir y cómo verificarlo.

## Próximos pasos

- Más simbologías: EAN-8, UPC-A, Code 128, QR, ITF-14 y DataMatrix, cada una como una clase registrada.
- Formatos SVG y PDF.
- Hojas de etiquetas listas para imprimir.
