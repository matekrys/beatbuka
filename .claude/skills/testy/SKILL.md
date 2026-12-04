---
name: testy
description: Tryb testowy projektu BeatBuka. Użyj, gdy autor pisze „/testy” albo „testy:” i pod spodem wypisuje zmiany. Każda wypisana zmiana przechodzi przez osobną gałąź test/*, osobną sesję wykonawczą, porównanie starej i nowej wersji oraz akceptację autora, zanim trafi na stałe do main.
---

# Testy: zmiany najpierw na próbę

Autor pisze `/testy`, a pod spodem listę zmian. **Wszystko, co jest pod tym poleceniem, jest wersją testową.** Nic z tej listy nie trafia na `main`, do bramki ani do automatów, dopóki autor nie napisze „wdrażamy test/<nazwa>”.

## Kto co robi

- **Kierownik projektu** (sesja, w której padło `/testy`) planuje, zleca, sprawdza i relacjonuje. Sam nie buduje dużych rzeczy.
- **Sesja wykonawcza** robi zmianę. Do każdego zadania tworzysz **świeżą sesję** (create_session, tag `beatbuka`). Starych, rozbudowanych sesji nie wznawiasz, bo ich wznowienie zużywa dużo limitu.
- **Pracuje tylko jedna sesja naraz.** Następną odpalasz po raporcie poprzedniej.

## Kroki

1. **Rozbij listę na zadania.** Każdy punkt autora to jedno zadanie albo grupa powiązanych punktów. Niejasne punkty doprecyzuj z autorem przed zleceniem i od razu podaj swoją rekomendację. Słabe miejsca pomysłu nazwij wprost.
2. **Gałąź:** `test/<krótki-opis>` od aktualnego `main`. Podgląd `/test/` pokazuje zawsze najświeższą gałąź `test/*`, więc **naraz żyje jedna gałąź testowa**. Kolejne punkty dokładasz do niej albo czekasz na wdrożenie poprzedniej.
3. **Zlecenie sesji.** Prompt musi być samowystarczalny:
   - kontekst projektu i pliki do przeczytania (README.md, docs/kontrakty/typy.md, docs/wersje-testowe.md, docs/jezyk-interfejsu.md);
   - decyzje autora dosłownie;
   - zakaz pushowania na `main`;
   - testy do przejścia;
   - zrzuty stara vs nowa;
   - raport do kierownika przez send_message.
4. **Co sesja musi dostarczyć:**
   - zielone testy: `cd web && npm test`, tsc, `node --experimental-strip-types --test kupony/*.test.ts`, pytest, testy bramki, jeśli dotyczy;
   - **wygląd:** zrzuty stara (main) i nowa w 1440 i 390 px, webp w `docs/zrzuty/test-<opis>/`;
   - **model albo kupony:** raport porównania w `reports/porownania/test-<opis>.md` (ile typów zmienia pewność i o ile, co wchodzi do puli kuponów albo z niej wypada, kupony obu wersji, backtest, gdy zmienia się wzór);
   - potwierdzenie przez gh api, że „Strona” zbudowała `/test/` z jej commitem.
5. **Sprawdzenie przez kierownika przed relacją autorowi:**
   - pobierz gałąź (`git fetch`);
   - skan diffu względem `main` na klucze i dane osobowe (repo jest publiczne): `ghp_`, `github_pat_`, `AIza`, `sk-`, adresy e-mail;
   - obejrzyj zrzuty (konwersja webp → png i odczyt);
   - sprawdź, czy liczby w raporcie są spójne.
6. **Relacja autorowi:** krótko, po polsku. Napisz:
   - link https://matekrys.github.io/beatbuka/test/ i przypomnienie o Ctrl+F5;
   - co porównać, punkt po punkcie;
   - najważniejsze liczby;
   - słabe miejsca, mówione wprost;
   - na co czekasz: „wdrażamy test/<nazwa>”, „wdrażamy bez X” albo lista poprawek.
7. **Poprawki autora** idą na tę samą gałąź, najlepiej do tej samej sesji, póki jest świeża. Wracasz do kroku 5.
8. **Wdrożenie** dopiero po wyraźnym „wdrażamy”:
   - sprawdź, że `origin/main` jest przodkiem gałęzi, inaczej zleć scalenie `main` do gałęzi i testy;
   - ostatni skan;
   - `git push origin origin/test/<nazwa>:refs/heads/main`;
   - poczekaj na zielony build „Strona”;
   - poproś autora o usunięcie gałęzi na GitHubie (Branches, kosz), bo sesje nie mogą kasować gałęzi;
   - zarchiwizuj sesję wykonawczą;
   - dopisz decyzję do dokumentu projektu w Claude Docs.

## Wyjątki i pułapki

- **Bramka (gateway/) nie ma kopii testowej.** Jej zmiany muszą być wstecznie zgodne z wersją na `main` i wchodzą od razu po testach. Wygląd i zachowanie strony dalej idą przez `test/*`.
- **Dane testowe modelu** liczy workflow „Model testowy” tylko wtedy, gdy commit zmienia kod modelu albo kuponów. Po commicie zmieniającym samą stronę `/test/` wraca do danych głównych. Jeśli to przeszkadza w porównaniu, poproś autora o ręczne uruchomienie „Model testowy” (Actions → Model testowy → Run workflow).
- **Wersja testowa nie zapisuje** niczego w bramce. Blokowane metody są wypisane w `web/src/bramka/testowa.ts`, a każdą nową metodę zapisu trzeba tam dopisać.
- **Poprawki błędów**, które nie zmieniają liczb ani wyglądu, mogą iść wprost na `main` także poza `/testy`, ale zawsze z relacją do autora.
- **Limit użycia:** gdy sesja stanie na limicie, ustaw wznowienie (send_later) na godzinę resetu podaną w błędzie.
