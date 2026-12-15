# NM Radionuclide Planner — Guía de uso

Aplicación web con las propiedades de los radionucleidos de medicina nuclear, cálculos de decaimiento, estimación de dosis externa, cribado de efluentes líquidos (trabajadores de la red de alcantarillado y de planta depuradora) y dosis a acompañantes tras el alta de un paciente de terapia.

*Versión en español de `docs/USER_GUIDE.md`. Si las dos difieren, prevalece la inglesa, que es la que se mantiene con el código. Las referencias bibliográficas se citan tal como se publicaron.*

**Distribución local:** mantenga la carpeta suministrada completa y abra `index.html` en un navegador web actual.

---

## Inicio rápido

No hace falta instalación ni autenticación:

- **Directamente desde el disco**: abra `index.html`; la dirección empezará por `file://`.
- **Servidor web local (opcional)**: sirva la carpeta con cualquier servidor estático y abra su dirección `localhost`, por ejemplo `http://localhost:8000/`.
- **Navegadores**: Firefox, Chrome, Safari o Edge actuales, en ordenador o móvil.
- **Sin conexión**: las calculadoras funcionan sin conexión con la copia local completa (abierta desde `file://`, o desde la caché local de una copia cargada antes por HTTP(S)); las referencias externas necesitan conexión.
- **Instalar como aplicación (PWA)**: servida desde `localhost` o HTTPS, un navegador compatible ofrece «Instalar» / «Añadir a pantalla de inicio»; la aplicación funciona entonces de forma independiente y totalmente sin conexión.
- **Informes y CSV**: Decaimiento, Dosis, Efluentes y Acompañantes tienen un botón **Informe / PDF** (datos de entrada, resultados, método, fuentes, advertencia y línea de firma; use «Guardar como PDF» del navegador) y una exportación CSV en la que cada fila repite la versión de la aplicación, el build, la versión de los datos, la hora de exportación (UTC) y los datos de entrada necesarios para reproducir el resultado.
- **Punto o coma decimal**: todos los campos numéricos admiten los dos (`0.3` o `0,3`; también `1e-7`). Se rechaza un número con dos separadores o con separador de millares (`1.000,5`, `1 000`); un único separador seguido de exactamente tres cifras (`1.500`) se lee como decimal, y una nota bajo el campo dice cómo se ha leído. El botón **1.5 / 1,5** de la cabecera elige el separador de los resultados, gráficas e informes que se muestran; por defecto, el del idioma del navegador. Los archivos CSV usan siempre el punto decimal. Los nombres de magnitudes y las referencias conservan su forma habitual.
- **EN / ES**, en la cabecera, muestra las pantallas en español (por defecto, en inglés). Solo cambia el texto mostrado: los valores, los cálculos, los archivos CSV y el separador decimal no cambian. Los informes salen en el idioma de la pantalla; los CSV, siempre en inglés.
- **Ayuda de los campos**: un ⓘ junto a la etiqueta explica el campo; se abre al pasar el ratón, con el teclado o al tocarlo. Los avisos y las reglas que importan mientras escribe siguen visibles bajo el campo.
- **Los resultados se actualizan mientras escribe** en las cuatro calculadoras. Un dato no válido se nombra en un recuadro rojo bajo el formulario, el campo se resalta y los resultados se ocultan hasta que se corrige: el informe y el CSV describen siempre los datos que hay en pantalla.
- **Buscador de nucleidos** (Decaimiento y Dosis): escriba el nucleido en cualquiera de sus formas habituales (`Lu-177`, `177Lu`, `Lu177`, `99mTc`) y elíjalo de la lista. La coincidencia exacta aparece primero, las entradas revisadas antes que las ampliadas de ICRP 107, y los estados metaestables (Lu-177m, Y-90m) llevan la marca *metaestable*. Si edita el campo sin elegir, los resultados se ocultan hasta que elija un nucleido; **Esc** recupera el anterior.
- Cada página explica su método, fuentes y limitaciones en sus propios bloques *Método* y de notas (plegados: pulse el título marcado con ▸ para abrirlos); esta guía —**Guía** en el menú— da la finalidad, el uso y las limitaciones principales.

---

## Páginas principales

### 1. Propiedades (`index.html`)

**Finalidad**: periodos de semidesintegración, modos de desintegración, constantes de tasa de dosis y valores de la normativa española de los radionucleidos.

**Uso**:
1. **Busque** por nucleido (`Tc-99m`, `99mTc`), por nombre del elemento en inglés o en español («technetium», «tecnecio») o por aplicación. Los botones de modalidad filtran las 40 entradas revisadas: con una modalidad elegida no aparece una entrada revisada de otra y, si eso deja la tabla vacía, se ofrece **Mostrar todas las modalidades**. Si no hay coincidencias entre ellas, aparecen automáticamente los resultados ampliados de ICRP 107 (1252 nucleidos) y los identificadores que solo figuran en las tablas reglamentarias.
2. **Lea la tabla**: periodo de semidesintegración, desintegración, las constantes **Γ^K-air** (μGy·h⁻¹·GBq⁻¹·m²), **Γ^H\*(10)** y **Γ^H'(0,07)** (μSv·h⁻¹·GBq⁻¹·m²), energía fotónica representativa, el nivel individual de concentración de vertido (IS-28) y el valor de la tabla A1 del RD 1217/2024. Una celda sin valor dice por qué (*No figura en la tabla*, *No calculado*, *No aplicable*).
3. **Abra un nucleido** para ver el panel de detalle: periodo de semidesintegración y su fuente (ICRP 107 o DDEP), E<sub>máx</sub> β (el punto final más alto de todas las ramas β, con β por desintegración; se señalan las ramas menores y la progenie de la cadena), espectro fotónico (E ≥ 20 keV, rendimiento ≥ 0,01 %) en gráfica y tabla —la gráfica muestra el rendimiento de cada línea, o su parte de Γ^H\*(10), que indica qué líneas aportan la tasa de dosis, en escala logarítmica (se ven las líneas débiles) o lineal (**Log / Lineal**)—, las tablas A1 y B del RD 1217/2024 y el coeficiente de ingestión de adultos en que se basa el nivel de vertido.
4. **Exporte** la tabla en CSV, con la procedencia de cada constante.

**Limitaciones principales**: el nivel de vertido es solo una de las condiciones del apartado II.A.4 de la IS-28 (no se evalúan la suma de las fracciones de la mezcla ni los límites anuales); los valores del RD 1217/2024 son para un solo nucleido; las constantes ampliadas de ICRP 107 están calculadas, no validadas manualmente; las aplicaciones de ejemplo son ilustrativas y no indican autorización ni disponibilidad en España.

**Ejemplo** (resultado del modelo de la aplicación, no un valor de referencia validado): «Am-241»: T½ = 432,2 a, desintegración α; 21 líneas fotónicas seleccionadas (X y γ); Γ^H\*(10) calculada ≈ 7,0 μSv·h⁻¹·GBq⁻¹·m².

---

### 2. Calculadora de decaimiento (`decay.html`)

**Finalidad**: actividad de un nucleido aislado tras un tiempo, tiempo hasta alcanzar una actividad objetivo y comprobaciones de desclasificación y exención del RD 1217/2024 para un solo nucleido.

**Uso**:
1. Elija un nucleido (revisado o ampliado) e introduzca la **actividad inicial** (MBq, GBq, mCi, Ci, kBq).
2. Indique el tiempo como **fecha/hora de referencia y objetivo** (hora local del dispositivo) o como **tiempo transcurrido**, que prevalece si se rellena.
3. **Actividad objetivo** opcional: el tiempo hasta alcanzarla (un objetivo ≥ A₀ se indica como ya alcanzado o inalcanzable; cero, como nunca alcanzado en un tiempo finito).
4. **Masa del material evaluado** opcional, la masa que contiene la actividad (indique si incluye el contenedor). Habilita la comprobación de desclasificación de la tabla A1 y los criterios de exención de la tabla B, que el anexo II A.1 establece *por separado*: a) actividad total de una fuente frente a la columna 3; b) actividad por unidad de masa de un material en cantidad moderada (≤ 1000 kg) frente a la columna 2. La tabla B se refiere a prácticas con cantidades moderadas (anexo IV B: no más de 1000 kg), de modo que con una masa superior a 1000 kg no se aplica ninguno de los dos criterios y rige el anexo II A.1.c (tabla A1). Y-88 y Ba-133, que no figuran en la tabla B, usan los valores de la Resolución del CSN de 16 de junio de 2025 (anexo II A.3.a), rotulados «valor del CSN».
5. **Resultados** (se actualizan mientras escribe): A(t), fracción restante, la curva de decaimiento y una tabla de valores. Sin tiempo transcurrido ni fecha objetivo, los valores son los de t = 0, y una nota lo indica.

**Limitaciones principales**: un solo nucleido; no se evalúan mezclas ni sumas de varias fuentes; alcanzar el nivel de la tabla A1 no es por sí solo una desclasificación (se aplica el anexo III). Un valor igual al nivel cuenta como *en el nivel o por debajo*, sea cual sea la unidad en que se introdujo la actividad (una diferencia relativa inferior a 10⁻¹² se trata como redondeo, no como superación).

**Ejemplo** (periodo almacenado 6,007 h): 1000 MBq de Tc-99m → tras 6 horas ≈ 500 MBq; tiempo hasta 100 MBq ≈ 20,0 horas.

---

### 3. Estimador de dosis (`dose.html`)

**Finalidad**: tasa de equivalente de dosis y equivalente de dosis integrado a una distancia de una fuente puntual, con blindaje opcional.

**Uso**:
1. Elija el nucleido y la **actividad** (A₀ es la actividad al comienzo de cada exposición). Para un nucleido ampliado de ICRP 107 con progenie de periodo corto (Ge-68 → Ga-68, Sn-113 → In-113m, Mo-99 → Tc-99m…), **Progenie de periodo corto** permite elegir entre la progenie en equilibrio (por defecto, como en las cadenas revisadas) y el progenitor solo (fuente recién separada).
2. **Distancia** en m o cm (por debajo de 0,25 m el resultado lleva un aviso: ahí el modelo de fuente puntual depende del tamaño real de la fuente).
3. **Blindaje** opcional —plomo, hierro elemental (ρ = 7,874 g/cm³, no un acero genérico) u hormigón normal / ligero— y **transmisión del paciente** opcional en % (vacío = sin atenuación del paciente; no hay valor por defecto: depende de la energía, la anatomía y la geometría). *Detalles del blindaje* indica el método empleado: el ajuste de Archer de haz amplio de Oumano et al. (2025) para Tc-99m, F-18, I-131 y Lu-177 tras plomo u hormigón; en los demás casos, atenuación de haz estrecho ponderada por el espectro con factor de acumulación (*build-up*). Da la primera CHR/CDR y avisa cuando parte del espectro queda fuera del intervalo tabulado.
4. **Exposición**: tiempo por administración y administraciones por año; elija si se integra el decaimiento físico durante cada exposición.
5. **Resultados** (se actualizan mientras escribe): tasa en t = 0 y tras el decaimiento, tasa de referencia a 1 m, dosis anual integrada de **H\*(10)** (estimador de la dosis efectiva) y de **H'(0,07)** (indicador para piel y extremidades), y la tasa en función de la distancia.
6. **Comparación con los límites anuales** (solo cribado orientativo): porcentajes de los límites del Real Decreto 1029/2022: para los **trabajadores expuestos** (art. 11), 20 mSv/a de dosis efectiva, 100 mSv en el cristalino a lo largo de cinco años oficiales consecutivos con un máximo de 50 mSv en un único año oficial, y 500 mSv/a en piel y extremidades; para los **miembros del público** (art. 15), 1 mSv/a de dosis efectiva, 15 mSv/a en el cristalino y 50 mSv/a en la piel. No se emite ningún veredicto de «seguro». El informe incluye la misma comparación.

**Limitaciones principales**: fuente puntual; no se modelan la dispersión en la sala ni la distribución de la fuente. H\*(10) y H'(0,07) son magnitudes de vigilancia radiológica de áreas: estas estimaciones no demuestran el cumplimiento (las magnitudes personales son Hp(10), Hp(0,07) y Hp(3); el art. 34 del RD 1029/2022 permite estimar las dosis de los trabajadores de categoría B a partir de la vigilancia del lugar de trabajo). No se modela el decaimiento entre administraciones. **Y-90**: ninguna línea fotónica supera el filtro de la aplicación; Dosis ofrece solo un escenario experimental de radiación de frenado (*bremsstrahlung*) con valores hipotéticos de contenedor (sin derivación documentada ni medida), sin la dosis beta directa y sin veredicto reglamentario. Para otros nucleidos sin líneas fotónicas no se hace ninguna estimación, lo que no prueba que no haya riesgo externo.

**Ejemplo**: 100 MBq de Tc-99m, fuente puntual a 50 cm, sin blindaje, 10 min por administración, 200 administraciones al año, decaimiento integrado:
- Ḣ\*(10) = Γ·A/r² = 21,72 × 0,100 / 0,50² ≈ 8,7 μSv/h
- H\*(10) anual integrado ≈ 0,29 mSv/a (200 × ≈ 1,43 μSv)
- Son resultados del modelo de fuente puntual de la aplicación para estos datos, no una dosis medida ni una declaración de seguridad o de cumplimiento.

---

### 4. Efluentes líquidos — trabajadores de alcantarillado y de depuradora (`effluent.html`)

**Finalidad**: dosis efectiva anual de cribado debida al Lu-177, I-131, Lu-177m, Tc-99m y F-18 excretados por pacientes de medicina nuclear, para dos receptores adaptados de NUREG/CR-5814 (1992), ambos miembros del público respecto al titular: **Escenario 1**, un trabajador de la red de alcantarillado (agua residual y aerosol), y **Escenario 2**, un trabajador de planta depuradora (EDAR) que manipula lodos (lodo deshidratado y polvo resuspendido). Son receptores distintos y sus dosis nunca se suman.

**Uso**:
1. **Término fuente**: marque los nucleidos; pacientes al año × ciclos × actividad administrada por ciclo, que se supone excretada en su totalidad; la fracción excretada en el hospital; *Depósitos* para los nucleidos retenidos en depósitos de decaimiento (entonces solo sale su parte del vertido anual de los depósitos). El escenario 1 recibe lo que sale del hospital; el escenario 2, además, la actividad excretada en el domicilio en la zona servida por la depuradora. El ⓘ junto a cada nucleido indica qué contiene su campo de actividad (en ámbar para el I-131, que no tiene actividad administrada por defecto: introduzca el valor de la instalación); los avisos y la fuente de cada valor por defecto están en *Fuentes e hipótesis del término fuente por defecto*.
2. Parámetros del **escenario 1** y del **escenario 2**: un ⓘ junto a cada dato que necesita explicación; todos los valores por defecto y su fuente están en *Fuentes e hipótesis*. Los datos de la planta (volumen de agua, producción de lodos según PRTR-España) son propios de cada emplazamiento.
3. **Comunes**: tasa de respiración, vertido anual de los depósitos y un criterio de dosis **definido por el usuario** (no se le atribuye base reglamentaria).
4. Los resultados se actualizan mientras escribe: dosis por nucleido y por escenario (**Mostrar valores intermedios** añade el factor de decaimiento, las concentraciones y la dosis por GBq), con los coeficientes usados y un contraste orientativo con los factores de NUREG/CR-5814 y del IAEA SRS-19.

**Limitaciones principales**:
- Es un modelo de cribado: vertido anual dividido entre el volumen anual de agua o la producción de lodos, con decaimiento solo durante el tránsito.
- Los coeficientes externos son cálculos PHITS de José Ramón Sendón del Río, el autor, válidos solo para sus geometrías de modelo y solo de fotones en el escenario 1 (cotas inferiores: la radiación de frenado omitida está acotada en +0,55 % para el Lu-177 y en +0,08 % como máximo para los demás). Ninguno cubre la lámina infinita de NUREG/CR-5814.
- El F-18 no tiene coeficiente externo para el escenario 2, de modo que ese total es una suma parcial (≥).
- El I-131 no tiene actividad administrada por defecto: introduzca el valor de la instalación.
- **No es una evaluación completa del vertido**: las condiciones del apartado II.A.4 de la IS-28 y la desclasificación de mezclas se evalúan aparte.

**Ejemplo** (valores por defecto; Lu-177, e I-131 incluido con 0,8 GBq por tratamiento introducidos como valor ilustrativo; sin depósitos de decaimiento; geometría de 45 × 45 × 3 m):
- Escenario 1: Lu-177 1498,5 GBq/a → 0,0172 mSv/a; I-131 20 GBq/a → 0,0027 mSv/a; total 0,0199 mSv/a
- Escenario 2 (100 % de zona servida, el valor por defecto): Lu-177 3330 GBq/a → 3,55 mSv/a; I-131 40 GBq/a → 0,524 mSv/a; total 4,07 mSv/a
- Con los dos nucleidos en depósitos de decaimiento (1 GBq/a en total), el escenario 2 baja a 2,21 mSv/a

---

### 5. Dosis a acompañantes tras el alta (`caregiver.html`)

**Finalidad**: dosis externa a una persona cuidadora, familiar o tercera persona debida a un paciente tratado con Lu-177 o I-131 tras el alta, con la tasa máxima en el alta y el periodo mínimo de restricción que cumplen un criterio. Adaptación del libro de cálculo *Dosis_acompanantes_simple_v2.1.xlsx* de José Ramón Sendón del Río, autor de la aplicación.

**Uso**:
1. **Cinética predefinida** opcional (Lu-177-PSMA-617, Lu-177-DOTATATE o I-131 NaI según la indicación, de la bibliografía citada en la página): rellena el radiofármaco, la fase rápida, los periodos efectivos, los ciclos y el perfil, nunca la tasa medida ni la convivencia. En «Cinéticas predefinidas y sus fuentes», cada una muestra la **dispersión que publica su fuente** —media ± DE (Kurth 2018; presunta en Demir 2016, cuya tabla 1 no nombra el estadístico), mediana con cuartiles y extremos (Monserrat 2023) o la dispersión de los valores de la literatura (Gayol Vilorio 2025)— para que los valores extremos que pruebe sean defendibles; los valores del Foro para I-131 son fijos y no la tienen.
2. **Datos del caso**: tasa de dosis medida a 1 m en el alta, momento del alta y final de la fase rápida (ambos desde la administración), periodos efectivos, ciclos, categoría de la persona expuesta, restricción mínima opcional de la ficha técnica y el **perfil de proximidad** (factores medidos de DOTATATE, las aproximaciones de I-131 / Lu-177 con el contacto tomado a 0,4 m, o medidas propias). Las distancias se eligen de la lista del perfil; no se interpola.
3. **Convivencia**: dos filas, cada una con los días de restricción desde el alta y las horas al día y la distancia durante y después de la restricción. El selector de **escenario de convivencia** carga las condiciones de la tabla 3.B 1 del Foro CSN-SEPR-SEFM (2011) y su párrafo sobre compañeros de trabajo —pareja, niños menores de 1 año, de 1–2, 2–5, 5–11 y mayores de 11 años, compañero de trabajo, trabajo con niños— en las horas y distancias de las dos filas, da nombre a las filas y propone la categoría (si luego elige una distinta de la adoptada en esta aplicación para ese escenario, aparece un aviso; para los niños es el criterio del público a cualquier edad, una decisión de esta aplicación y no del Foro). Nunca cambia los días de restricción, que empiezan **vacíos**: la restricción mínima y la adoptada no dependen de ellos y se muestran desde el principio, de modo que usted introduce los días que decida o pulsa **Usar la restricción adoptada en la tabla**; la dosis de la tabla y la tasa máxima aparecen al introducir los días. Cualquier edición manual, o el **escenario libre**, deja la tabla a su criterio y permite dar nombre a las filas (una compañera embarazada, otros horarios u otras personas). Método › Condiciones de convivencia muestra la tabla, el párrafo de compañeros de trabajo y qué columnas del Foro reproduce la app.
4. Los resultados se actualizan mientras escribe:
   - la dosis por administración y por tratamiento frente al criterio;
   - los cálculos inversos: tasa máxima, restricción mínima y adoptada, y dosis con restricción indefinida (un suelo; o una asíntota superior cuando hay más contacto durante la restricción que después, y entonces restringir solo aumenta la dosis);
   - la curva de dosis frente a la restricción;
   - una autocomprobación.

**Criterios por categoría**: se aplican por tratamiento, con todos los ciclos juntos. Son criterios de evaluación adoptados en esta aplicación, no valores fijados por la normativa para este tratamiento: el RD 601/2019 exige restricciones de dosis para las personas cuidadoras, pero no fija ningún valor.
- Persona cuidadora ≤ 60 años: 3 mSv (EC RP 97, Foro 2011).
- Persona cuidadora > 60 años: 5 mSv (ICRP 103 párr. 351, ICRP 94, IAEA SSG-46).
- Público: 1 mSv (art. 15 del RD 1029/2022).
- Compañero de trabajo: 0,3 mSv (RP 97, Foro).

El criterio nunca cambia la dosis calculada.

**Limitaciones principales**: una sola persona y ciclos iguales; la integral de la magnitud operacional medida estima la exposición externa, no la dosis efectiva individual ni la dosis fetal; no se incluyen la contaminación interna ni la dosis antes del alta; la ocupación es una media diaria (h/24). Bajo los resultados, la página acota la dosis para cualquier horario con las horas declaradas en cada intervalo de 24 h desde el alta (solo con restricciones de días enteros): en cada intervalo, la tasa se toma al inicio (cota superior) o al final (cota inferior). El contacto cercano al principio del día hace que la media subestime la dosis; las cotas son máximas en la fase rápida y con un alta temprana (valores por defecto sin restricción: ×0,75 a ×1,35). Son informativas y nunca cambian la dosis.

**Ejemplo**:
- Datos (valores por defecto): Lu-177-PSMA-617, 15 µSv/h a 1 m a las 6 h, persona cuidadora ≤ 60 años; convivencia diurna de 6 h/d a 1 m; dormir aparte durante la restricción y después 8 h/d en contacto.
- Al abrir: restricción mínima 2,92 d → adoptada 3 d.
- Con **Usar la restricción adoptada en la tabla** (3 d en las dos filas): dosis por administración 0,488 mSv; tratamiento 2,93 mSv frente a 3 mSv; tasa máxima en el alta 15,4 µSv/h; cotas por la ocupación promediada diaria de 2,32 a 3,69 mSv (×0,79 a ×1,26).

---

## Modo oscuro

Si no se ha guardado ninguna elección, la aplicación sigue el modo claro u oscuro del dispositivo. El **botón de luna / sol** de la esquina superior derecha lo cambia; esa elección se guarda en el navegador y desde entonces prevalece.

## Atajos de teclado

| Tecla | Acción |
|-----|--------|
| `/` | Propiedades: situar el cursor en la barra de búsqueda |
| `Escape` | Propiedades: borrar la búsqueda y cerrar el panel de detalle. Decaimiento y Dosis: cerrar la lista de nucleidos |
| `↑` `↓` `Enter` | Decaimiento y Dosis: recorrer la lista de nucleidos y seleccionar |
| `Alt+D` | Activar o desactivar el modo oscuro (todas las páginas) |

---

## Calidad de los datos y limitaciones

- **Base de datos revisada (40 nucleidos)**:
  - 32 tienen valores publicados de comparación en Cornejo et al. (2015). Su Γ^K-air es el valor que se muestra.
  - Γ^H\*(10) y Γ^H'(0,07) se recalculan con los datos fotónicos de ICRP 107 (2008) y la tabla A.21 de ICRP 74 (1996), salvo la Γ^H\*(10) del Cs-137 y del Mo-99+Tc-99m, que conservan el valor publicado. 24 de las 32 Γ^H\*(10) quedan dentro de ±2 % de los valores publicados, esas dos incluidas; las diferencias se indican, no se concilian.
  - Ga-68, Zr-89, Cu-67, Tb-161, Ho-166, Ra-223 y Ac-225 no tienen comparación publicada. En las cadenas alfa se supone toda la progenie retenida y en equilibrio.
  - El Pd-103 incluye el Rh-103m, y el Cs-137 y el Mo-99+Tc-99m incluyen sus descendientes, también en equilibrio. La Γ^H'(0,07) de estos dos últimos está calculada: Cornejo no publica ninguna para ellos.
  - Y-90: ninguna línea fotónica supera el filtro de la aplicación, por lo que no tiene constantes fotónicas.
- **Periodos de semidesintegración**: cada uno indica su fuente, ICRP 107 (2008) o el valor recomendado del DDEP (LNHB/CEA).
- **Coeficientes de conversión y filtro de fotones**: tabla A.21 de ICRP 74, 25 energías impresas, interpolación log-log (a 1,5 MeV se conserva el valor impreso de 6,90 pSv·cm² aunque las propias columnas de la tabla dan 7,04); líneas fotónicas con E ≥ 20 keV y rendimiento ≥ 0,01 % (un rendimiento exactamente igual a 0,01 % se conserva).
- **Base de datos ampliada (1252 nucleidos, ICRP 107)**:
  - Las constantes se calculan con el mismo método, pero no están validadas manualmente.
  - La progenie de periodo corto (T½ ≤ 1/10 del progenitor y ≤ 30 d, criterio de la aplicación) se incluye por defecto en equilibrio y se marca con «+».
  - No se incluyen los espectros beta continuos ni la radiación de frenado.
  - Solo sirve de referencia y estimación; no está validada para uso clínico.
- **Blindaje**: factores de acumulación de fuente puntual isótropa en medio infinito (ANSI/ANS-6.4.3) aplicados a barreras finitas; la desviación no es conservadora en todos los casos; no sustituye al diseño del blindaje estructural.
- **H'(0,07)**: indicador de vigilancia radiológica de áreas para piel y extremidades, solo fotones; no se calcula la dosis directa de partículas beta o electrones.
- **Uso**: estimaciones de protección radiológica; contraste con las fuentes primarias antes de cualquier presentación reglamentaria.

---

## Solución de problemas

**La búsqueda no da resultados**: compruebe la grafía («Tc-99m») o busque por nombre del elemento (en inglés o en español) o por aplicación; la base de datos de ICRP 107 se consulta automáticamente.

**No cargan los datos de ICRP 107**: la base de datos va incluida en la copia local y no necesita conexión. Busque en la consola del navegador (F12) si falta `data/icrp107-data.js`. En una PWA instalada, borre los datos del sitio de esta aplicación o anule el registro de su *service worker* y recargue una vez con conexión. Con `file://`, mantenga la carpeta completa.

**La dosis calculada parece demasiado alta o baja**: compruebe la unidad de actividad (MBq o GBq), que la distancia introducida corresponde a la unidad elegida (m o cm), y recuerde que las constantes ampliadas de ICRP 107 están calculadas, no validadas.

**¿Puedo usar los valores de ICRP 107 en documentación reglamentaria?** No sin una verificación independiente; use valores publicados y revisados por pares cuando existan.

**¿Qué versión estoy usando?** La versión figura al final del pie de cada página (y también en los informes y en los CSV). Tras una actualización, una copia instalada o en caché puede mostrar la versión anterior hasta que la actualización se haya descargado e instalado; una recarga posterior ya la sirve. Compruebe la versión en el pie.

---

## Referencias

- **Cornejo Díaz N., Brosed Serreta A., Ruiz Manzano P.** (2015). "Constantes de tasa de kerma en aire y de tasa de equivalente de dosis ambiental de algunos radionucleidos utilizados en aplicaciones médicas." *Radioprotección* (SEPR), Nº 83, 39–42.
- **ICRP Publication 74** (1996). "Conversion Coefficients for Use in Radiological Protection against External Radiation."
- **ICRP Publication 107** (2008). "Nuclear Decay Data for Dosimetric Calculations." Endo & Eckerman.
- **DDEP — Decay Data Evaluation Project**. LNHB/CEA *Table de Radionucléides*, periodos recomendados (consultada el 14 de octubre de 2026); Mougeot X. et al., *Metrologia* 62 (2025) 029001/029002 y 63 (2026) 019001 para las evaluaciones recientes; *Table of Radionuclides*, Monographie BIPM-5 (Bureau International des Poids et Mesures), recopilación de las evaluaciones del DDEP.
- **ICRP Publication 116** (2010). "Conversion Coefficients for Radiological Protection Quantities for External Radiation Exposures." Con las correcciones de ICRP Publication 129 (2015).
- **ICRP Publication 119** (2012). "Compendium of Dose Coefficients based on ICRP Publication 60." Transcripción numérica de las tablas a) y b) del anexo III del RD 783/2001.
- **Real Decreto 783/2001**, Anexo III, tablas a) y b) (coeficientes de dosis para el público). Derogado por el RD 1029/2022, cuya disposición transitoria tercera —y la Resolución del CSN de 3 de abril de 2024— mantienen en vigor estos coeficientes para los miembros del público.
- **[Real Decreto 1029/2022](https://www.boe.es/buscar/act.php?id=BOE-A-2022-21682)**, de 20 de diciembre, Reglamento sobre protección de la salud contra los riesgos derivados de la exposición a las radiaciones ionizantes. BOE-A-2022-21682.
- **[Real Decreto 601/2019](https://www.boe.es/buscar/act.php?id=BOE-A-2019-15604)**, de 18 de octubre, sobre justificación y optimización del uso de las radiaciones ionizantes para la protección radiológica de las personas con ocasión de exposiciones médicas. BOE-A-2019-15604. Los arts. 6.2 y 7.2 exigen establecer restricciones de dosis para las personas cuidadoras, sin fijar sus valores.
- **[Real Decreto 1217/2024](https://www.boe.es/buscar/act.php?id=BOE-A-2024-25205)**, de 3 de diciembre, Reglamento sobre instalaciones nucleares y radiactivas, y otras actividades relacionadas con la exposición a las radiaciones ionizantes. BOE-A-2024-25205.
- **Instrucción IS-28** (CSN, 22 de septiembre de 2010). BOE nº 246, 11 de octubre de 2010 (BOE-A-2010-15594); errores corregidos por la Resolución del CSN de 11 de noviembre de 2010. El CSN ha abierto una consulta pública previa sobre una revisión 1: compruebe la versión vigente en la relación de instrucciones del CSN antes de basarse en el nivel del apartado II.A.4.
- **NIST XCOM / XAAMDI**. Coeficientes de atenuación másica de fotones del plomo, el hierro elemental y el hormigón ordinario.
- **Trubey D.K.** (1991). *New Gamma-Ray Buildup Factor Data for Point Kernel Calculations: ANS-6.4.3 Standard Reference Data*. NUREG/CR-5740 / ORNL/RSIC-49/R1, Table 3.
- **Oumano M. et al.** (2025). "Shielding resources for four common radiopharmaceuticals utilized for imaging and therapy: Tc-99m, F-18, I-131, and Lu-177." *J Appl Clin Med Phys* 26(5):e70084. DOI 10.1002/acm2.70084 (CC BY 4.0).
- **Zanzonico P.B. et al.** (1999). "Bremsstrahlung radiation exposure from pure beta-ray emitters." *J Nucl Med* 40(6):1024–1028. Solo como base metodológica; el artículo no tabula las constantes de contenedor.
- **Kennedy W.E. Jr. et al.** (1992). *Evaluation of Exposure Pathways to Man From Disposal of Radioactive Materials Into Sanitary Sewer Systems*. NUREG/CR-5814 / PNL-7892, U.S. NRC.
- **IAEA Safety Reports Series No. 19** (2001). "Generic Models for Use in Assessing the Impact of Discharges of Radioactive Substances to the Environment."
- **Monserrat Fuertes et al.** (2023). "Individualisation of radiation protection recommendations for patients treated with [177Lu]Lu-DOTA-TATE." *EJNMMI Physics* 10:50. DOI 10.1186/s40658-023-00570-7 (CC BY 4.0).
- **Gayol Vilorio et al.** (2025). "Cálculo del periodo de restricciones tras el alta radiológica de pacientes sometidos a terapia metabólica con [177Lu]Lu-DOTA-TATE y [177Lu]Lu-PSMA-617." *Rev. Fís. Méd.* 26(2):27–36.
- **Kurth J. et al.** (2018). "External radiation exposure, excretion and effective half-life in 177Lu-PSMA-targeted therapies." *EJNMMI Research* 8:32 (CC BY 4.0).
- **Demir M. et al.** (2016). "Evaluation of radiation safety in 177Lu-PSMA therapy and outpatient treatment protocol." *J. Radiol. Prot.* 36(2):269. DOI 10.1088/0952-4746/36/2/269.
- **Foro CSN-SEPR-SEFM** (2011). *Criterios de alta de pacientes y medidas para la protección radiológica del público después de tratamientos metabólicos con 131I*.
- **European Commission, Radiation Protection 97** (1998). *Radiation protection following iodine-131 therapy (exposures due to out-patients or discharged in-patients)*.
- **ICRP Publication 94** (2004). "Release of patients after therapy with unsealed radionuclides." **ICRP Publication 103** (2007), párr. 351.
- **IAEA SSG-46** (2018), párr. 2.49, e **IAEA Safety Reports Series No. 63** (2009), "Release of patients after radionuclide therapy."

---

## Autor

**José Ramón Sendón del Río** — aplicación y código; recopilación, recálculo y verificación de los datos (base de datos revisada, tablas reglamentarias, índice de ICRP 107); los coeficientes PHITS de tasa de dosis externa de la página de efluentes; el libro de cálculo de acompañantes adaptado en Caregiver. Los informes PHITS y el libro de cálculo de acompañantes están disponibles a petición al autor.

## Soporte y comentarios

Para incidencias, preguntas o peticiones de mejora, diríjase al autor o a quien le suministró su copia de la aplicación.

## Herramientas de desarrollo

Esta aplicación se ha desarrollado con la ayuda de herramientas de programación con IA —Anthropic **Claude Code** y OpenAI **Codex**— manejadas, revisadas y dirigidas por el autor, José Ramón Sendón del Río, que sigue siendo el único autor y licenciante del código original. Estas herramientas no tienen ninguna autoría, derecho de autor ni interés de licencia sobre la aplicación; esta declaración es un aviso voluntario de transparencia, no una obligación de la licencia.

La corrección no depende de cómo se escribió el código:
- **Datos numéricos**: se toman de las fuentes citadas (ICRP, NIST, NUREG/ANS, DDEP, BOE y los artículos citados). Se transcriben donde la fuente los tabula y se calculan a partir de ellas donde se indica (por ejemplo, las constantes Γ operacionales y los espectros de blindaje ponderados por dosis). Cada valor indica su estado; los valores de contenedor del Y-90 son hipotéticos, sin derivación documentada.
- **Cálculos**: las baterías de pruebas automáticas los contrastan con referencias externas.
- **Uso profesional**: su adopción requiere la validación humana independiente descrita en la hoja de aceptación.

---

## Licencia

El código original de la aplicación se distribuye bajo la **Licencia Pública de la Unión Europea, versión 1.2 únicamente (EUPL-1.2)**. Puede usarse en entornos docentes, de investigación, reglamentarios, comerciales y sanitarios, con sujeción a los términos de la licencia, incluidos sus requisitos de *copyleft* y de disponibilidad del código fuente. La EUPL tiene [versión oficial en español](https://interoperable-europe.ec.europa.eu/collection/eupl/eupl-text-eupl-12), con el mismo valor que la inglesa.

Esta aplicación se suministra directamente en forma de código fuente legible por máquina. Los archivos HTML, CSS y JavaScript correspondientes, junto con los archivos de licencia y de atribución, acompañan a cada copia local; no se necesita ningún servicio externo de código fuente.

La EUPL no cambia la licencia del software y los datos de terceros incluidos. En particular, los datos de desintegración ICRP-07 conservan los términos educativos, de investigación y sin ánimo de lucro de `LICENSE.TXT`; las demás fuentes conservan los términos indicados en `THIRD_PARTY_NOTICES.md`. Los textos completos y el mapa de alcance figuran en **Acerca de, guía y licencias** dentro de la aplicación; esos textos se muestran en inglés.

Para uso reglamentario, contraste con las fuentes primarias y consulte a las autoridades de protección radiológica competentes.
