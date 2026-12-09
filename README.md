# Ambient (`szs_ambient`)

Oświetlenie ambientowe na iDrive 7 (MGU), pisane pod X5 xDrive45e (G05). Każda strefa kabiny może świecić w dowolnym
kolorze RGB i mieć własny efekt, np. drzwi przenikają między kolorami, a deska świeci na stałe. Można mieć jeden wygląd
na stałe albo osobny wygląd dla każdego trybu jazdy, także hybrydowego, a przy zmianie trybu kolor przechodzi płynnie.
Opcjonalnie każdy profil kierowcy BMW ma swoje kolory. Menu obsługuje się ikonami, bez czytania napisów.

![Wygląd](docs/1-wyglad.png)

## Co umie

- **Menu z ikon (od 0.2.0):** każdy wybór to kafelek z obrazkiem, a mała mapka kabiny pokazuje, co świeci i na jaki
  kolor. Po lewej są trzy widoki: wygląd, zestawy i profil.
- **Duży przełącznik u góry ekranu:** po lewej **jeden wygląd** (zawsze ten sam, niezależnie od trybu jazdy), po
  prawej **wg trybu jazdy** (wygląd na co dzień plus własny wygląd dla Sport+, Sport, Hybrid, Electric i innych).
  Ten sam przełącznik jest też na stronie profilu. Po włączeniu trybów pojawiają się kafelki trybów: domek to wygląd
  na co dzień, zielona kropka oznacza tryb, w którym auto jest teraz, a ikona łańcucha oznacza tryb bez własnego
  wyglądu (świeci jak na co dzień).
- **Gdzie:** kafelki stref z mapką (cała kabina, deska, drzwi przednie, drzwi tylne, konsola, podłoga, dach i reszta),
  potem linie, podświetlenie albo oba, a na końcu ponumerowane pojedyncze listwy, które auto naprawdę zgłosiło.
  Drugie dotknięcie listwy wraca do całej strefy. Strzałka w tył zabiera strefie, części albo listwie własny kolor.
  Listwy dodają się same, takie jakie auto poda (np. dach panoramiczny).
- **Efekt osobno dla każdej strefy:** stały, oddech (45–100 % jasności, ok. 20 s, równymi dla oka krokami) albo przenikanie, z tempem
  (1–3 strzałki). Strefa bez własnego efektu bierze go z całej kabiny. Oddech jest płynny, gdy oddychające listwy
  mają jeden kolor; przy kilku kolorach auto odświeża każdą listwę osobno (co ~12 s) i oddech mruga.
- **POWER (gaz):** dla każdego trybu jazdy osobno. Włączasz i wybierasz kolor, a gdy auto zbliża się do pełnej mocy,
  światła płynnie (ok. 1 s w górę, 2 s z powrotem) przechodzą z Twoich ustawień w ten kolor. Moc to silnik spalinowy
  (moment × obroty) plus elektryczny (wskazówka eDRIVE), względem 290 kW; na samym prądzie względem 83 kW silnika
  elektrycznego. Zaczyna od 40 % maksimum, pełny kolor od 85 %. W logu co 10 s zapisuje się najwyższa moc
  (`power: max ... kW`).
- **Kolor:** 32 próbki (24 odcienie co 15° i 8 bieli i pasteli), jasność na pasku 10 stopni między słoneczkami,
  oraz kafelek z autem, czyli kolor z menu BMW. Przy przenikaniu dotknięcie próbki dodaje ją do paska kolorów
  (do 8 kolorów), a kosz go czyści.
- **Zestawy:** „+” zapisuje cały edytowany wygląd, dotknięcie karty wkłada go z powrotem, kosz (dwa dotknięcia)
  usuwa. Mieści się 8 zestawów.
- **Tryby jazdy** (`drive.js`): Sport+, Sport, Sport Individual, Hybrid, Electric i Adaptive (w autach bez hybrydy
  zamiast Hybrid i Electric są Comfort i Eco Pro). Zmiana trybu przechodzi w nowy kolor w 1,5 s.
- **Profile kierowców:** na stronie profilu (albo w Ustawieniach) wybierasz wspólne kolory albo osobne dla każdego
  profilu BMW. Nowy profil zaczyna od kopii wspólnych, a profil Gość zawsze używa wspólnych.

Uczciwie o płynności: auto przyjmuje jedną zmianę listwy na ok. 200 ms. Gdy cała kabina ma ten sam efekt, idzie to
jednym zapisem na magistralę (ok. 2,5 zmiany na sekundę). Efekt tylko na części stref wymaga zapisów do pojedynczych
listew, więc odświeża się wolniej (ok. 1 zmiana na sekundę na listwę). Taki efekt wygląda najlepiej wolno albo jako
oddech.

![Stały wygląd](docs/3-staly.png) ![Profil](docs/4-profil.png)
![Zestawy](docs/5-zestawy.png) ![Przenikanie](docs/2-przenikanie.png)
![POWER](docs/7-power.png)

## Poprawione dekodowanie trybów (PHEV)

Auto podaje tryb w `FES.statusFESVehicleDynamicSwitchHMI.actualValueModeDrivingExperience` jako liczbę albo nazwę.
Hybryda plug-in ma własne numery, więc tabela tylko dla aut spalinowych „rozjeżdża się” z trybami: 15 nie jest
Sport Individual, a 17–21 nie są Comfort ani Eco. Tu każda wartość ma swój tryb:

| liczba | nazwa | tryb |
|---|---|---|
| 1 / 15 | SPORT_DYNAMIC / PHEV_SPORT_STANDARD | Sport |
| 2 / 23 / 28 | SPORT_EXPERT / PHEV_SPORT_PLUS / BOOST | Sport+ |
| 3 / 16 | SPORT_INDIVIDUAL / PHEV_SPORT_INDIVIDUAL | Sport Individual |
| 4–6 | COMFORT* | Comfort |
| 7–9 | ECO_PRO* | Eco Pro |
| 10 | ADAPTIVE | Adaptive |
| 17–19 | PHEV_HYBRID_STANDARD / _ECO / _COMFORT | Hybrid |
| 20–21 | PHEV_ELECTRIC_STANDARD / _INDIVIDUAL | Electric |

Wartość, która nie jest trybem (0, 22, 255, nieznana), **nie zmienia** koloru. Każdą nową wartość z auta widać raz
w logu (`driving mode: the car sends …`).

## Jak steruje światłem

Kolory idą do modułów LED na dwóch magistralach LIN sterownika nadwozia (BDC, adres 0x40) przez diagnostykę head unitu.
Ten sam sposób, przetestowany na autach, ma `ambient_config` z cauliflowermossgrape/idrive7-apps (MIT); stamtąd pochodzą
`lin.js`, `lights.js` i `scenes.js`. **Bramka** `gate.js` przepuszcza wyłącznie:

- odczyt modułów świateł (`22 DA5F` / `22 E3D1`),
- indeks i sesję sterownika (`22 F150` / `22 F186`),
- zapis koloru jednego modułu (`2E DA5E` / `2E E3D1`, 7 bajtów).

Wszystko inne jest odrzucane, zanim dotrze do auta: sesje, resety, kodowania, procedury i inne zapisy. Kolor trzyma
się 60 s i jest odświeżany. Gdy cała magistrala ma jeden kolor, idzie on jednym zapisem do wszystkich jej listew
(NAD 0), więc dostają go też listwy, których sterownik nie ma na liście. Gdy aplikacja przestaje działać, moduły same wracają do koloru auta po najwyżej 254 s.

**Auto zamknięte i zostawione** (`away.js`): stan `VehicleCondition` 1–3 albo head unit idący spać przy wyłączonym
zapłonie. Wtedy aplikacja oddaje światło autu i nic nie zapisuje, żeby sterownik nadwozia mógł zasnąć. Gdy ktoś
wsiądzie, wraca kolor aktualnego trybu. Auto, które nie podaje stanu, uznaje się za zostawione po 15 min bez jazdy
i bez użycia aplikacji.

Ustawienia w menu BMW to tylko dwa przełączniki: **Steruj oświetleniem** i **Osobne kolory dla każdego profilu**.
Kolory zapisuje plik `looks.json` w folderze danych aplikacji (zapis atomowy), a nie listy w menu, więc pokrętło
iDrive się nie zawiesza.

## Ważne: odinstaluj Ambient Light (IterioDev)

Gdy Ambient Light albo jego narzędzie Comfort też steruje światłami, oba programy zmieniają kolor na zmianę. Ambient
wykrywa to (`others.js`): wtedy nic nie zapisuje i pokazuje czerwony pasek. Przed instalacją wyłącz w Ambient Light
ambient i kolory trybów albo odinstaluj go przez Store (Seats może zostać, jeśli jego ambient jest wyłączony).

## Status: niesprawdzone na aucie

- Zapis kolorów jest sprawdzony w `ambient_config` (m.in. G20), a ta aplikacja jeszcze nie była w X5. W logu szukaj
  linii `lights: N found` (które listwy auto zgłosiło) i `ambient: …` (co zostało ustawione).
- Odczyt profilu kierowcy (`personalization.SessionManager` / `UserAccount`) działa tak jak w Eco Quest. Nazwa profilu
  na aucie jest jeszcze niesprawdzona (w logu: `profiles: …`).
- Aplikacja nie patrzy, czy ambient jest włączony w menu BMW: kolor zapisany do modułów LED może je zapalić, nawet
  gdy w menu BMW ambient jest wyłączony. Do wyłączenia służy przełącznik **Steruj oświetleniem**. Na aucie trzeba
  sprawdzić, jak zachowuje się BMW.
- Liczby trybów PHEV pochodzą z tego, co dekoduje Horology Cluster. Nowe wartości trafią do logu.
- Podświetlenia głośników i tweeterów Bowers & Wilkins nie da się tak sterować: zostają w kolorze z menu BMW.

## Instalacja (przez MGU Store, gdy będziesz gotów)

1. Repozytorium na GitHubie: `SzymonStach19/ambient-modes` (z `mgu-repo.json`).
2. Store → Settings → **Add source** → `SzymonStach19/ambient-modes` → zainstaluj **Ambient**.

Wymaga `idrive7-renderd` i `mgu-inputgate`. Nigdy nie zabijaj aplikacji ani MainApp ręcznie (3 awarie w ~30 s kasują
wszystkie aplikacje).

## Testy (na komputerze, bez auta)

```bash
node test/run.js
```

- `test/szs_ambient/main_flow.test.js` uruchamia całą aplikację na atrapie auta: zmiany trybu, profile, przyciski
  ekranu, wyłączenie.
- `lights_flow.test.js` sprawdza, co trafia do modułów LED.
- `drive.test.js` sprawdza pełną tabelę trybów.
- `gate.test.js` sprawdza, co bramka odrzuca.
- `manifest.test.js` pilnuje limitu 20 wierszy w ustawieniach.
- `pages.test.js` rysuje każdą kartę tak jak auto (renderer GPU) i jak podgląd na komputerze.

Podglądy ekranów rysuje `node tools/preview.js` (do `docs/`), a ikonę `node tools/make_icon.js apps/szs_ambient/icon.png`.

## Licencje

Kod aplikacji i kit: MIT (`LICENSE`, `kit/LICENSE`). Pliki z `ambient_config` (MIT) są opisane w
`apps/szs_ambient/NOTICE`. Nie ma tu kodu aplikacji IterioDev. Czcionka Manrope: SIL OFL 1.1.
