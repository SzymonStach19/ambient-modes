# Ambient (`szs_ambient`)

Oświetlenie ambientowe na iDrive 7 (MGU), pisane pod X5 xDrive45e (G05). Działa w dowolnym kolorze RGB, osobno dla
każdej strefy kabiny. Każdy tryb jazdy, także hybrydowy, może mieć swój wygląd, a przy zmianie trybu kolor przechodzi
płynnie w nowy. Do wyboru jest przenikanie między własnymi kolorami, a opcjonalnie każdy profil kierowcy BMW może mieć
osobne kolory.

![Wygląd](docs/1-wyglad.png)

## Co umie

- **Widok auta z góry** (`cartop.js`, lewa strona ekranu): X5 narysowany z góry z wyciętym dachem. Na zewnątrz
  widać karoserię z połyskiem lakieru, nerki, reflektory, lusterka, szyby i tylne lampy, w środku deskę, kierownicę,
  konsolę i fotele. Każda listwa LED świeci tam, gdzie siedzi w aucie, a kabina delikatnie łapie kolor ambientu. Obok
  jest lista stref z kolorem i liczbą listew; dotknięcie strefy na liście wybiera ją do edycji. Zanim auto poda swoje
  listwy, widać przykładowy układ (G20).
- **Strefy:** Deska rozdzielcza, Drzwi przednie, Drzwi tylne, Konsola środkowa, Podłoga i Dach z resztą. Każda strefa
  może mieć własny kolor albo zostać przy kolorze auta.
- **Kolor:** 12 próbek do wyboru, odcień zmieniany co 15°, jasność co 10 %. Jest też „BMW auto”, czyli kolor z menu BMW.
- **Animacje:**
  - **Stały.**
  - **Oddech.**
  - **Przenikanie:** wybierasz 2–5 kolorów (np. czerwony → pomarańczowy → żółty), a cała kabina płynnie przechodzi
    z jednego w drugi i wraca do pierwszego. Tempo do wyboru: Wolno, Średnio albo Szybko.
- **Tryby jazdy** (`drive.js`): Sport+, Sport, Sport Individual, Hybrid, Electric i Adaptive (w autach bez hybrydy
  zamiast Hybrid i Electric są Comfort i Eco Pro). Tryb bez własnego wyglądu świeci jak „Na co dzień”. Zmiana trybu
  przechodzi w nowy kolor w 1,5 s.
- **Profile kierowców:** opcja „Osobne kolory dla każdego profilu” (karta Profil albo Ustawienia). Każdy profil BMW ma
  wtedy swoje kolory i tryby; nowy profil zaczyna od kopii wspólnych. Profil Gość zawsze używa wspólnych kolorów, więc
  gość niczego nikomu nie zmieni.

![Tryby jazdy](docs/3-tryby.png) ![Przenikanie](docs/2-przenikanie.png)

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
się 60 s i jest odświeżany. Gdy aplikacja przestaje działać, moduły same wracają do koloru auta po najwyżej 254 s.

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

Podglądy ekranów rysuje `node tools/preview.js` (do `docs/`), a ikonę `node tools/make_icon.js apps/szs_ambient/icon.png`.

## Licencje

Kod aplikacji i kit: MIT (`LICENSE`, `kit/LICENSE`). Pliki z `ambient_config` (MIT) są opisane w
`apps/szs_ambient/NOTICE`. Nie ma tu kodu aplikacji IterioDev. Czcionka Manrope: SIL OFL 1.1.
