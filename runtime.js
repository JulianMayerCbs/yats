(() => {
  const tables = {"buchungen.csv":"Id;Status;Datum;Stunden;Stundenart;Ziel;Ort;TextRechnung;TextIntern;Kunde;Projekt;SapNr;SapStatus;Erstellt;SapStunden;SapTexte\ndemo-2026-09-14-1;lokal;2026-09-14;7,00;fakturiert;DEMO|Regenbogen|MAL;Remote;Wolken sortieren;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-09-14T07:00:00Z;;\ndemo-2026-09-14-2;lokal;2026-09-14;1,00;nicht fakturiert;I-DEMO||PLAN;Remote;Pinselwerkstatt;;Demo-Werkstatt;Intern - Verwaltung;;;2026-09-14T08:00:00Z;;\ndemo-2026-09-15-1;lokal;2026-09-15;6,00;fakturiert;DEMO|Regenbogen|MAL;Remote;Regenbogen mischen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-09-15T07:00:00Z;;\ndemo-2026-09-15-2;lokal;2026-09-15;2,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Sternenroute abfliegen;;Mondpost Knisterstern;Nachtversand;;;2026-09-15T08:00:00Z;;\ndemo-2026-09-16-1;lokal;2026-09-16;1,50;Reise;DEMO-MOND|Sternenroute|NAV;Others;Anreise zur Zauberwerkstatt;;Mondpost Knisterstern;Nachtversand;;;2026-09-16T07:00:00Z;;\ndemo-2026-09-16-2;lokal;2026-09-16;6,50;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Kraterpost verteilen;;Mondpost Knisterstern;Nachtversand;;;2026-09-16T08:00:00Z;;\ndemo-2026-09-17-1;lokal;2026-09-17;5,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Mondpakete packen;;Mondpost Knisterstern;Nachtversand;;;2026-09-17T07:00:00Z;;\ndemo-2026-09-17-2;lokal;2026-09-17;3,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Drachenminze pflanzen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-09-17T08:00:00Z;;\ndemo-2026-09-18-1;lokal;2026-09-18;4,50;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Funkensprenger testen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-09-18T07:00:00Z;;\ndemo-2026-09-18-2;lokal;2026-09-18;3,50;nicht fakturiert;I-DEMO||PLAN;Remote;Pinselwerkstatt;;Demo-Werkstatt;Intern - Verwaltung;;;2026-09-18T08:00:00Z;;\ndemo-2026-09-21-1;lokal;2026-09-21;6,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Sternenroute abfliegen;;Mondpost Knisterstern;Nachtversand;;;2026-09-21T07:00:00Z;;\ndemo-2026-09-21-2;lokal;2026-09-21;2,00;nicht fakturiert;I-DEMO||PLAN;Remote;Zauberkiste ordnen;;Demo-Werkstatt;Intern - Verwaltung;;;2026-09-21T08:00:00Z;;\ndemo-2026-09-22-1;lokal;2026-09-22;6,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Kraterpost verteilen;;Mondpost Knisterstern;Nachtversand;;;2026-09-22T07:00:00Z;;\ndemo-2026-09-22-2;lokal;2026-09-22;3,50;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Glutsamen ziehen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-09-22T08:00:00Z;;\ndemo-2026-09-23-1;lokal;2026-09-23;5,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Drachenminze pflanzen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-09-23T07:00:00Z;;\ndemo-2026-09-23-2;lokal;2026-09-23;3,00;fakturiert;DEMO|Regenbogen|MAL;Remote;Nebelwalzen testen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-09-23T08:00:00Z;;\ndemo-2026-09-24-1;lokal;2026-09-24;4,50;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Funkensprenger testen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-09-24T07:00:00Z;;\ndemo-2026-09-24-2;lokal;2026-09-24;3,50;fakturiert;DEMO|Regenbogen|MAL;Remote;Wolken sortieren;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-09-24T08:00:00Z;;\ndemo-2026-09-25-1;lokal;2026-09-25;7,00;fakturiert;DEMO|Regenbogen|MAL;Remote;Regenbogen mischen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-09-25T07:00:00Z;;\ndemo-2026-09-25-2;lokal;2026-09-25;1,00;nicht fakturiert;I-DEMO||PLAN;Remote;Zauberkiste ordnen;;Demo-Werkstatt;Intern - Verwaltung;;;2026-09-25T08:00:00Z;;\ndemo-2026-09-28-1;lokal;2026-09-28;5,50;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Glutsamen ziehen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-09-28T07:00:00Z;;\ndemo-2026-09-28-2;lokal;2026-09-28;2,50;nicht fakturiert;I-DEMO||PLAN;Remote;Werkstattrunde;;Demo-Werkstatt;Intern - Verwaltung;;;2026-09-28T08:00:00Z;;\ndemo-2026-09-29-1;lokal;2026-09-29;5,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Drachenminze pflanzen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-09-29T07:00:00Z;;\ndemo-2026-09-29-2;lokal;2026-09-29;3,00;nicht fakturiert;I-DEMO||PLAN;Remote;Ideenbuch pflegen;;Demo-Werkstatt;Intern - Verwaltung;;;2026-09-29T08:00:00Z;;\ndemo-2026-09-30-1;lokal;2026-09-30;1,50;Reise;DEMO|Regenbogen|MAL;Others;Anreise zur Zauberwerkstatt;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-09-30T07:00:00Z;;\ndemo-2026-09-30-2;lokal;2026-09-30;6,50;fakturiert;DEMO|Regenbogen|MAL;Remote;Wolken sortieren;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-09-30T08:00:00Z;;\ndemo-2026-10-01-1;lokal;2026-10-01;7,00;fakturiert;DEMO|Regenbogen|MAL;Remote;Regenbogen mischen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-10-01T07:00:00Z;;\ndemo-2026-10-01-2;lokal;2026-10-01;1,00;nicht fakturiert;I-DEMO||PLAN;Remote;Zauberkiste ordnen;;Demo-Werkstatt;Intern - Verwaltung;;;2026-10-01T08:00:00Z;;\ndemo-2026-10-02-1;lokal;2026-10-02;6,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Kraterpost verteilen;;Mondpost Knisterstern;Nachtversand;;;2026-10-02T07:00:00Z;;\ndemo-2026-10-02-2;lokal;2026-10-02;2,00;nicht fakturiert;I-DEMO||PLAN;Remote;Werkstattrunde;;Demo-Werkstatt;Intern - Verwaltung;;;2026-10-02T08:00:00Z;;\ndemo-2026-10-05-1;lokal;2026-10-05;5,00;fakturiert;DEMO|Regenbogen|MAL;Remote;Nebelwalzen testen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-10-05T07:00:00Z;;\ndemo-2026-10-05-2;lokal;2026-10-05;3,00;nicht fakturiert;I-DEMO||PLAN;Remote;Ideenbuch pflegen;;Demo-Werkstatt;Intern - Verwaltung;;;2026-10-05T08:00:00Z;;\ndemo-2026-10-06-1;lokal;2026-10-06;6,00;fakturiert;DEMO|Regenbogen|MAL;Remote;Wolken sortieren;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-10-06T07:00:00Z;;\ndemo-2026-10-06-2;lokal;2026-10-06;3,50;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Kometenfahrplan zeichnen;;Mondpost Knisterstern;Nachtversand;;;2026-10-06T08:00:00Z;;\ndemo-2026-10-07-1;lokal;2026-10-07;7,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Sternenroute abfliegen;;Mondpost Knisterstern;Nachtversand;;;2026-10-07T07:00:00Z;;\ndemo-2026-10-07-2;lokal;2026-10-07;1,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Lavabeete umtopfen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-10-07T08:00:00Z;;\ndemo-2026-10-08-1;lokal;2026-10-08;6,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Kraterpost verteilen;;Mondpost Knisterstern;Nachtversand;;;2026-10-08T07:00:00Z;;\ndemo-2026-10-08-2;lokal;2026-10-08;2,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Glutsamen ziehen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-10-08T08:00:00Z;;\ndemo-2026-10-09-1;lokal;2026-10-09;5,50;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Drachenminze pflanzen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-10-09T07:00:00Z;;\ndemo-2026-10-09-2;lokal;2026-10-09;2,50;nicht fakturiert;I-DEMO||PLAN;Remote;Ideenbuch pflegen;;Demo-Werkstatt;Intern - Verwaltung;;;2026-10-09T08:00:00Z;;\ndemo-2026-10-12-1;lokal;2026-10-12;4,50;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Kometenfahrplan zeichnen;;Mondpost Knisterstern;Nachtversand;;;2026-10-12T07:00:00Z;;\ndemo-2026-10-12-2;lokal;2026-10-12;3,50;nicht fakturiert;I-DEMO||PLAN;Remote;Pinselwerkstatt;;Demo-Werkstatt;Intern - Verwaltung;;;2026-10-12T08:00:00Z;;\ndemo-2026-10-13-1;lokal;2026-10-13;7,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Sternenroute abfliegen;;Mondpost Knisterstern;Nachtversand;;;2026-10-13T07:00:00Z;;\ndemo-2026-10-13-2;lokal;2026-10-13;1,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Lavabeete umtopfen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-10-13T08:00:00Z;;\ndemo-2026-10-14-1;lokal;2026-10-14;1,50;Reise;DEMO-MOOS|Feuerbeet|BEET;Others;Anreise zur Zauberwerkstatt;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-10-14T07:00:00Z;;\ndemo-2026-10-14-2;lokal;2026-10-14;6,50;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Glutsamen ziehen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-10-14T08:00:00Z;;\ndemo-2026-10-15-1;lokal;2026-10-15;5,50;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Drachenminze pflanzen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-10-15T07:00:00Z;;\ndemo-2026-10-15-2;lokal;2026-10-15;2,50;fakturiert;DEMO|Regenbogen|MAL;Remote;Nebelwalzen testen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-10-15T08:00:00Z;;\ndemo-2026-10-16-1;lokal;2026-10-16;6,00;fakturiert;DEMO|Regenbogen|MAL;Remote;Wolken sortieren;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-10-16T07:00:00Z;;\ndemo-2026-10-16-2;lokal;2026-10-16;2,00;nicht fakturiert;I-DEMO||PLAN;Remote;FZA · freier Nachmittag;;Demo-Werkstatt;Intern - Verwaltung;;;2026-10-16T08:00:00Z;;\ndemo-2026-10-19-1;lokal;2026-10-19;7,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Lavabeete umtopfen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-10-19T07:00:00Z;;\ndemo-2026-10-19-2;lokal;2026-10-19;1,00;nicht fakturiert;I-DEMO||PLAN;Remote;Zauberkiste ordnen;;Demo-Werkstatt;Intern - Verwaltung;;;2026-10-19T08:00:00Z;;\ndemo-2026-10-20-1;lokal;2026-10-20;6,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Glutsamen ziehen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-10-20T07:00:00Z;;\ndemo-2026-10-20-2;lokal;2026-10-20;3,50;fakturiert;DEMO|Regenbogen|MAL;Remote;Himmelsblau aufhellen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-10-20T08:00:00Z;;\ndemo-2026-10-21-1;lokal;2026-10-21;5,50;fakturiert;DEMO|Regenbogen|MAL;Remote;Nebelwalzen testen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-10-21T07:00:00Z;;\ndemo-2026-10-21-2;lokal;2026-10-21;2,50;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Mondpakete packen;;Mondpost Knisterstern;Nachtversand;;;2026-10-21T08:00:00Z;;\ndemo-2026-10-22-1;lokal;2026-10-22;5,00;fakturiert;DEMO|Regenbogen|MAL;Remote;Wolken sortieren;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-10-22T07:00:00Z;;\ndemo-2026-10-22-2;lokal;2026-10-22;3,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Kometenfahrplan zeichnen;;Mondpost Knisterstern;Nachtversand;;;2026-10-22T08:00:00Z;;\ndemo-2026-10-23-1;lokal;2026-10-23;4,50;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Sternenroute abfliegen;;Mondpost Knisterstern;Nachtversand;;;2026-10-23T07:00:00Z;;\ndemo-2026-10-23-2;lokal;2026-10-23;3,50;nicht fakturiert;I-DEMO||PLAN;Remote;Zauberkiste ordnen;;Demo-Werkstatt;Intern - Verwaltung;;;2026-10-23T08:00:00Z;;\ndemo-2026-10-26-1;lokal;2026-10-26;6,00;fakturiert;DEMO|Regenbogen|MAL;Remote;Himmelsblau aufhellen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-10-26T07:00:00Z;;\ndemo-2026-10-26-2;lokal;2026-10-26;2,00;nicht fakturiert;I-DEMO||PLAN;Remote;Werkstattrunde;;Demo-Werkstatt;Intern - Verwaltung;;;2026-10-26T08:00:00Z;;\ndemo-2026-10-27-1;lokal;2026-10-27;5,50;fakturiert;DEMO|Regenbogen|MAL;Remote;Nebelwalzen testen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-10-27T07:00:00Z;;\ndemo-2026-10-27-2;lokal;2026-10-27;2,50;nicht fakturiert;I-DEMO||PLAN;Remote;Ideenbuch pflegen;;Demo-Werkstatt;Intern - Verwaltung;;;2026-10-27T08:00:00Z;;\ndemo-2026-10-28-1;lokal;2026-10-28;1,50;Reise;DEMO-MOND|Sternenroute|NAV;Others;Anreise zur Zauberwerkstatt;;Mondpost Knisterstern;Nachtversand;;;2026-10-28T07:00:00Z;;\ndemo-2026-10-28-2;lokal;2026-10-28;6,50;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Kometenfahrplan zeichnen;;Mondpost Knisterstern;Nachtversand;;;2026-10-28T08:00:00Z;;\ndemo-2026-10-29-1;lokal;2026-10-29;4,50;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Sternenroute abfliegen;;Mondpost Knisterstern;Nachtversand;;;2026-10-29T07:00:00Z;;\ndemo-2026-10-29-2;lokal;2026-10-29;3,50;nicht fakturiert;I-DEMO||PLAN;Remote;Zauberkiste ordnen;;Demo-Werkstatt;Intern - Verwaltung;;;2026-10-29T08:00:00Z;;\ndemo-2026-10-30-1;lokal;2026-10-30;7,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Glutsamen ziehen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-10-30T07:00:00Z;;\ndemo-2026-10-30-2;lokal;2026-10-30;1,00;nicht fakturiert;I-DEMO||PLAN;Remote;Werkstattrunde;;Demo-Werkstatt;Intern - Verwaltung;;;2026-10-30T08:00:00Z;;\ndemo-2026-11-02-1;lokal;2026-11-02;5,50;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Mondpakete packen;;Mondpost Knisterstern;Nachtversand;;;2026-11-02T07:00:00Z;;\ndemo-2026-11-02-2;lokal;2026-11-02;2,50;nicht fakturiert;I-DEMO||PLAN;Remote;Ideenbuch pflegen;;Demo-Werkstatt;Intern - Verwaltung;;;2026-11-02T08:00:00Z;;\ndemo-2026-11-03-1;lokal;2026-11-03;5,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Kometenfahrplan zeichnen;;Mondpost Knisterstern;Nachtversand;;;2026-11-03T07:00:00Z;;\ndemo-2026-11-03-2;lokal;2026-11-03;3,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Funkensprenger testen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-11-03T08:00:00Z;;\ndemo-2026-11-04-1;lokal;2026-11-04;4,50;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Lavabeete umtopfen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-11-04T07:00:00Z;;\ndemo-2026-11-04-2;lokal;2026-11-04;3,50;fakturiert;DEMO|Regenbogen|MAL;Remote;Regenbogen mischen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-11-04T08:00:00Z;;\ndemo-2026-11-05-1;lokal;2026-11-05;7,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Glutsamen ziehen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-11-05T07:00:00Z;;\ndemo-2026-11-05-2;lokal;2026-11-05;1,00;fakturiert;DEMO|Regenbogen|MAL;Remote;Himmelsblau aufhellen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-11-05T08:00:00Z;;\ndemo-2026-11-06-1;lokal;2026-11-06;6,00;fakturiert;DEMO|Regenbogen|MAL;Remote;Nebelwalzen testen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-11-06T07:00:00Z;;\ndemo-2026-11-06-2;lokal;2026-11-06;2,00;nicht fakturiert;I-DEMO||PLAN;Remote;Ideenbuch pflegen;;Demo-Werkstatt;Intern - Verwaltung;;;2026-11-06T08:00:00Z;;\ndemo-2026-11-09-1;lokal;2026-11-09;5,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Funkensprenger testen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-11-09T07:00:00Z;;\ndemo-2026-11-09-2;lokal;2026-11-09;3,00;nicht fakturiert;I-DEMO||PLAN;Remote;Pinselwerkstatt;;Demo-Werkstatt;Intern - Verwaltung;;;2026-11-09T08:00:00Z;;\ndemo-2026-11-10-1;lokal;2026-11-10;6,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Lavabeete umtopfen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-11-10T07:00:00Z;;\ndemo-2026-11-10-2;lokal;2026-11-10;3,50;fakturiert;DEMO|Regenbogen|MAL;Remote;Regenbogen mischen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-11-10T08:00:00Z;;\ndemo-2026-11-11-1;lokal;2026-11-11;1,50;Reise;DEMO|Regenbogen|MAL;Others;Anreise zur Zauberwerkstatt;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-11-11T07:00:00Z;;\ndemo-2026-11-11-2;lokal;2026-11-11;6,50;fakturiert;DEMO|Regenbogen|MAL;Remote;Himmelsblau aufhellen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-11-11T08:00:00Z;;\ndemo-2026-11-12-1;lokal;2026-11-12;6,00;fakturiert;DEMO|Regenbogen|MAL;Remote;Nebelwalzen testen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-11-12T07:00:00Z;;\ndemo-2026-11-12-2;lokal;2026-11-12;2,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Mondpakete packen;;Mondpost Knisterstern;Nachtversand;;;2026-11-12T08:00:00Z;;\ndemo-2026-11-13-1;lokal;2026-11-13;5,50;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Kometenfahrplan zeichnen;;Mondpost Knisterstern;Nachtversand;;;2026-11-13T07:00:00Z;;\ndemo-2026-11-13-2;lokal;2026-11-13;2,50;nicht fakturiert;I-DEMO||PLAN;Remote;Pinselwerkstatt;;Demo-Werkstatt;Intern - Verwaltung;;;2026-11-13T08:00:00Z;;\ndemo-2026-11-16-1;lokal;2026-11-16;4,50;fakturiert;DEMO|Regenbogen|MAL;Remote;Regenbogen mischen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-11-16T07:00:00Z;;\ndemo-2026-11-16-2;lokal;2026-11-16;3,50;nicht fakturiert;I-DEMO||PLAN;Remote;Zauberkiste ordnen;;Demo-Werkstatt;Intern - Verwaltung;;;2026-11-16T08:00:00Z;;\ndemo-2026-11-17-1;lokal;2026-11-17;7,00;fakturiert;DEMO|Regenbogen|MAL;Remote;Himmelsblau aufhellen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-11-17T07:00:00Z;;\ndemo-2026-11-17-2;lokal;2026-11-17;1,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Kraterpost verteilen;;Mondpost Knisterstern;Nachtversand;;;2026-11-17T08:00:00Z;;\ndemo-2026-11-18-1;lokal;2026-11-18;6,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Mondpakete packen;;Mondpost Knisterstern;Nachtversand;;;2026-11-18T07:00:00Z;;\ndemo-2026-11-18-2;lokal;2026-11-18;2,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Drachenminze pflanzen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-11-18T08:00:00Z;;\ndemo-2026-11-19-1;lokal;2026-11-19;5,50;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Kometenfahrplan zeichnen;;Mondpost Knisterstern;Nachtversand;;;2026-11-19T07:00:00Z;;\ndemo-2026-11-19-2;lokal;2026-11-19;2,50;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Funkensprenger testen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-11-19T08:00:00Z;;\ndemo-2026-11-20-1;lokal;2026-11-20;6,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Lavabeete umtopfen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-11-20T07:00:00Z;;\ndemo-2026-11-20-2;lokal;2026-11-20;2,00;nicht fakturiert;I-DEMO||PLAN;Remote;FZA · freier Nachmittag;;Demo-Werkstatt;Intern - Verwaltung;;;2026-11-20T08:00:00Z;;\ndemo-2026-11-23-1;lokal;2026-11-23;7,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Kraterpost verteilen;;Mondpost Knisterstern;Nachtversand;;;2026-11-23T07:00:00Z;;\ndemo-2026-11-23-2;lokal;2026-11-23;1,00;nicht fakturiert;I-DEMO||PLAN;Remote;Werkstattrunde;;Demo-Werkstatt;Intern - Verwaltung;;;2026-11-23T08:00:00Z;;\ndemo-2026-11-24-1;lokal;2026-11-24;6,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Mondpakete packen;;Mondpost Knisterstern;Nachtversand;;;2026-11-24T07:00:00Z;;\ndemo-2026-11-24-2;lokal;2026-11-24;3,50;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Drachenminze pflanzen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-11-24T08:00:00Z;;\ndemo-2026-11-25-1;lokal;2026-11-25;1,50;Reise;DEMO-MOOS|Feuerbeet|BEET;Others;Anreise zur Zauberwerkstatt;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-11-25T07:00:00Z;;\ndemo-2026-11-25-2;lokal;2026-11-25;6,50;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Funkensprenger testen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-11-25T08:00:00Z;;\ndemo-2026-11-26-1;lokal;2026-11-26;5,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Lavabeete umtopfen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-11-26T07:00:00Z;;\ndemo-2026-11-26-2;lokal;2026-11-26;3,00;nicht fakturiert;I-DEMO||PLAN;Remote;Zauberkiste ordnen;;Demo-Werkstatt;Intern - Verwaltung;;;2026-11-26T08:00:00Z;;\ndemo-2026-11-27-1;lokal;2026-11-27;4,50;fakturiert;DEMO|Regenbogen|MAL;Remote;Himmelsblau aufhellen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-11-27T07:00:00Z;;\ndemo-2026-11-27-2;lokal;2026-11-27;3,50;nicht fakturiert;I-DEMO||PLAN;Remote;Werkstattrunde;;Demo-Werkstatt;Intern - Verwaltung;;;2026-11-27T08:00:00Z;;\ndemo-2026-11-30-1;lokal;2026-11-30;6,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Drachenminze pflanzen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-11-30T07:00:00Z;;\ndemo-2026-11-30-2;lokal;2026-11-30;2,00;nicht fakturiert;I-DEMO||PLAN;Remote;Ideenbuch pflegen;;Demo-Werkstatt;Intern - Verwaltung;;;2026-11-30T08:00:00Z;;\ndemo-2026-12-01-1;lokal;2026-12-01;5,50;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Funkensprenger testen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-12-01T07:00:00Z;;\ndemo-2026-12-01-2;lokal;2026-12-01;2,50;fakturiert;DEMO|Regenbogen|MAL;Remote;Wolken sortieren;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-12-01T08:00:00Z;;\ndemo-2026-12-02-1;lokal;2026-12-02;6,00;fakturiert;DEMO|Regenbogen|MAL;Remote;Sternenstaub abfüllen;FORECAST;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-12-02T07:00:00Z;;\ndemo-2026-12-02-2;lokal;2026-12-02;2,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Sternenroute abfliegen;;Mondpost Knisterstern;Nachtversand;;;2026-12-02T08:00:00Z;;\ndemo-2026-12-03-1;lokal;2026-12-03;4,50;fakturiert;DEMO|Regenbogen|MAL;Remote;Himmelsblau aufhellen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-12-03T07:00:00Z;;\ndemo-2026-12-03-2;lokal;2026-12-03;3,50;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Kraterpost verteilen;;Mondpost Knisterstern;Nachtversand;;;2026-12-03T08:00:00Z;;\ndemo-2026-12-04-1;lokal;2026-12-04;6,50;fakturiert;DEMO|Regenbogen|MAL;Remote;Nebelwalzen testen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-12-04T07:00:00Z;;\ndemo-2026-12-04-2;lokal;2026-12-04;1,50;nicht fakturiert;I-DEMO||PLAN;Remote;Wetterplan zeichnen;Flausch;Demo-Werkstatt;Intern - Verwaltung;;;2026-12-04T08:00:00Z;;\ndemo-2026-12-07-1;lokal;2026-12-07;5,50;fakturiert;DEMO|Regenbogen|MAL;Remote;Wolken sortieren;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-12-07T07:00:00Z;;\ndemo-2026-12-07-2;lokal;2026-12-07;2,50;nicht fakturiert;I-DEMO||PLAN;Remote;Pinselwerkstatt;;Demo-Werkstatt;Intern - Verwaltung;;;2026-12-07T08:00:00Z;;\ndemo-2026-12-08-1;lokal;2026-12-08;6,00;fakturiert;DEMO|Regenbogen|MAL;Remote;Regenbogen mischen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-12-08T07:00:00Z;;\ndemo-2026-12-08-2;lokal;2026-12-08;4,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Sternenroute abfliegen;;Mondpost Knisterstern;Nachtversand;;;2026-12-08T08:00:00Z;;\ndemo-2026-12-09-1;lokal;2026-12-09;1,50;Reise;DEMO-MOND|Sternenroute|NAV;Others;Anreise zur Zauberwerkstatt;;Mondpost Knisterstern;Nachtversand;;;2026-12-09T07:00:00Z;;\ndemo-2026-12-09-2;lokal;2026-12-09;6,50;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Kraterpost verteilen;;Mondpost Knisterstern;Nachtversand;;;2026-12-09T08:00:00Z;;\ndemo-2026-12-10-1;lokal;2026-12-10;5,00;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Mondpakete packen;;Mondpost Knisterstern;Nachtversand;;;2026-12-10T07:00:00Z;;\ndemo-2026-12-10-2;lokal;2026-12-10;4,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Drachenminze pflanzen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-12-10T08:00:00Z;;\ndemo-2026-12-11-1;lokal;2026-12-11;6,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Funkensprenger testen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-12-11T07:00:00Z;;\ndemo-2026-12-11-2;lokal;2026-12-11;2,00;nicht fakturiert;I-DEMO||PLAN;Remote;FZA · freier Nachmittag;;Demo-Werkstatt;Intern - Verwaltung;;;2026-12-11T08:00:00Z;;\ndemo-2026-12-14-1;lokal;2026-12-14;6,50;fakturiert;DEMO|Regenbogen|MAL;Remote;Regenbogen mischen;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-12-14T07:00:00Z;;\ndemo-2026-12-14-2;lokal;2026-12-14;1,50;nicht fakturiert;I-DEMO||PLAN;Remote;Wetterplan zeichnen;Flausch;Demo-Werkstatt;Intern - Verwaltung;;;2026-12-14T08:00:00Z;;\ndemo-2026-12-15-1;lokal;2026-12-15;2,25;fakturiert;DEMO|Regenbogen|MAL;Remote;Wolken sortieren;;Wolkenwäscherei Flausch;Himmelsfarben;;;2026-12-15T07:00:00Z;;\ndemo-2026-12-15-2;lokal;2026-12-15;5,75;fakturiert;DEMO-MOND|Sternenroute|NAV;Remote;Kraterpost verteilen;;Mondpost Knisterstern;Nachtversand;;;2026-12-15T08:00:00Z;;\ndemo-2026-12-16-1;lokal;2026-12-16;4,00;fakturiert;DEMO-MOOS|Feuerbeet|BEET;Remote;Drachenminze pflanzen;;Drachengärtnerei Funkelmoos;Glutgarten;;;2026-12-16T07:00:00Z;;\n","projekte.csv":"Kunde;ProjektID;Projekt;Kundenauftrag;Projektleiter;Phase;Aktivitaet;Arbeitspaket;Rolle;Rollencode;Fakturierbar;NichtFakturierbar;Orte;GebuchtStd;SollStd\r\nWolkenwäscherei Flausch;DEMO;Himmelsfarben;MOCK;Gräfin Goldquak;;;Regenbogen;Malerei;MAL;X;X;Remote | Others;0;200\r\nMondpost Knisterstern;DEMO-MOND;Nachtversand;MOCK-MOND;Kapitän Glitzerhut;;;Sternenroute;Navigation;NAV;X;X;Remote | Others;0;180\r\nDrachengärtnerei Funkelmoos;DEMO-MOOS;Glutgarten;MOCK-MOOS;Fee Farnlocke;;;Feuerbeet;Gartenkunst;BEET;X;X;Remote | Others;0;160\r\nDemo-Werkstatt;I-DEMO;Intern - Verwaltung;;;;;;Planung;PLAN;;X;Remote;0;0\r\n","kalender.csv":"Datum;Soll;Feiertag\n2026-09-14;8;\n2026-09-15;8;\n2026-09-16;8;\n2026-09-17;8;\n2026-09-18;8;\n2026-09-19;0;\n2026-09-20;0;\n2026-09-21;8;\n2026-09-22;8;\n2026-09-23;8;\n2026-09-24;8;\n2026-09-25;8;\n2026-09-26;0;\n2026-09-27;0;\n2026-09-28;8;\n2026-09-29;8;\n2026-09-30;8;\n2026-10-01;8;\n2026-10-02;8;\n2026-10-03;0;Tag der Deutschen Einheit\n2026-10-04;0;\n2026-10-05;8;\n2026-10-06;8;\n2026-10-07;8;\n2026-10-08;8;\n2026-10-09;8;\n2026-10-10;0;\n2026-10-11;0;\n2026-10-12;8;\n2026-10-13;8;\n2026-10-14;8;\n2026-10-15;8;\n2026-10-16;8;\n2026-10-17;0;\n2026-10-18;0;\n2026-10-19;8;\n2026-10-20;8;\n2026-10-21;8;\n2026-10-22;8;\n2026-10-23;8;\n2026-10-24;0;\n2026-10-25;0;\n2026-10-26;8;\n2026-10-27;8;\n2026-10-28;8;\n2026-10-29;8;\n2026-10-30;8;\n2026-10-31;0;\n2026-11-01;0;Allerheiligen\n2026-11-02;8;\n2026-11-03;8;\n2026-11-04;8;\n2026-11-05;8;\n2026-11-06;8;\n2026-11-07;0;\n2026-11-08;0;\n2026-11-09;8;\n2026-11-10;8;\n2026-11-11;8;\n2026-11-12;8;\n2026-11-13;8;\n2026-11-14;0;\n2026-11-15;0;\n2026-11-16;8;\n2026-11-17;8;\n2026-11-18;8;\n2026-11-19;8;\n2026-11-20;8;\n2026-11-21;0;\n2026-11-22;0;\n2026-11-23;8;\n2026-11-24;8;\n2026-11-25;8;\n2026-11-26;8;\n2026-11-27;8;\n2026-11-28;0;\n2026-11-29;0;\n2026-11-30;8;\n2026-12-01;8;\n2026-12-02;8;\n2026-12-03;8;\n2026-12-04;8;\n2026-12-05;0;\n2026-12-06;0;\n2026-12-07;8;\n2026-12-08;8;\n2026-12-09;8;\n2026-12-10;8;\n2026-12-11;8;\n2026-12-12;0;\n2026-12-13;0;\n2026-12-14;8;\n2026-12-15;8;\n2026-12-16;8;\n2026-12-17;8;\n2026-12-18;8;\n","rollstunden.csv":"Datum;Tage;Art;Gebucht;SaldoNach;RequestId;Kommentar\r\n","budget.csv":"Budget;Kunden;Suchbegriffe;Ab\r\nWolken;Wolkenwäscherei Flausch;Flausch;\r\n"};
  let version = Date.now();
  const modules = {  './csv': (module, require) => {
// Gemeinsames CSV-Format für YATS-Export (…) und normalisierten SAP-Export (sap-zeiten.csv).
// Beide Dateien haben exakt diese Spalten, damit sie sich direkt vergleichen lassen.
const COLUMNS = [
  'Datum',                // JJJJ-MM-TT
  'KundeNr',              // nur aus SAP bekannt
  'Kunde',
  'ProjektID',            // z. B. DEMO (aus projekte.csv)
  'Projekt',
  'Arbeitspaket',
  'Rolle',
  'Ort',
  'BeschreibungRechnung',
  'BeschreibungIntern',
  'StdGesamt',
  'StdFakturiert',
  'StdNichtFakturiert',
  'StdReise',
  'StdAbwesenheit',
  'UmsatzEUR',
];

function parseCsv(text, sep = ';', strict = false) {
  text = text.replace(/^﻿/, '');
  const rows = [];
  let row = [], field = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') inQ = false;
      else field += c;
    } else if (c === '"') inQ = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(v => v !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(v => v !== '')) rows.push(row);
  const [head = [], ...body] = rows;
  if (strict && (inQ || !head.length || body.some(r => r.length !== head.length)))
    throw Error('Unvollständige CSV-Datei. Synchronisation prüfen.');
  return body.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

function cell(v) {
  if (typeof v === 'number') v = v ? v.toFixed(2).replace('.', ',') : '';
  v = v == null ? '' : String(v);
  return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

// rows: Objekte mit Schlüsseln aus COLUMNS → CSV-Text (UTF-8 mit BOM, CRLF, Excel-tauglich)
function writeCsv(rows) {
  const lines = rows.map(r => COLUMNS.map(c => cell(r[c])).join(';'));
  return '﻿' + [COLUMNS.join(';'), ...lines].join('\r\n') + '\r\n';
}

module.exports = { COLUMNS, parseCsv, writeCsv };

},
  './forecast': (module, require) => {
// Vorausbuchung („Forecast“, 10.12.2026): Buchung, die beim Kunden schon abgerechnet ist, aber erst später
// geleistet wird. Erkennungszeichen ist das Wort FORECAST in Großbuchstaben – bevorzugt im internen Text (kurzes Feld,
// dort wird später auch die Abarbeitung vermerkt), aus Altbestand auch im Rechnungstext.
// Folgen: zählt nicht in den Freizeitverlust (FZV) und nicht in die Rollstunden (nicht gearbeitet), wohl aber in die
// Billable-Quote (fakturiert); bildet ab 01.12.2026 das Budget in Pre-Booked (lib/budget.js).
// Gleiche Regel im Browser: public/app.js (isForecast).
const FORECAST = /\bFORECAST\b/;
const isForecast = b => FORECAST.test(b.descInternal || '') || FORECAST.test(b.descInvoice || '');

module.exports = { isForecast, FORECAST };

},
  './store': (module, require) => {
// Zentrale Buchungstabelle buchungen.csv – die „Datenbank“ von YATS.
//
// Eine Zeile = eine Buchung = (sobald in SAP) genau eine SAP-Zeile. Spalten siehe COLUMNS.
// Status:
//   lokal       nur in YATS erfasst, noch nicht in SAP                          (editierbar)
//   übertragen  über die Oberfläche in SAP eingegeben, SAP-Nr. noch unbekannt (Rückfallweg)
//   sap         in SAP gebucht (SapNr gesetzt)
//   löschen     in SAP gebucht und zum Löschen vorgemerkt – wird beim nächsten Übertragen in SAP gelöscht
//   ändern      in SAP gebucht, neue Dauer und/oder neue Texte vorgemerkt – Update beim Übertragen.
//               Stunden/TextRechnung/TextIntern = neu, SapStunden = Dauer in SAP, SapTexte = JSON [Rechnung, Intern]
//               in SAP (nur gefüllt, wenn ein Text geändert wurde).
// Eigene Buchungen erkennt man an „Erstellt“ (Zeitpunkt der Anlage in YATS); reine SAP-Buchungen haben es leer.
// Kunde/Projekt sind lesbare Kopien für Excel und für Zeilen ohne Ziel (Abwesenheiten, alte Projekte);
// alles Weitere (Arbeitspaket, Rolle …) ergibt sich aus „Ziel“ und projekte.csv.
const data = require('./data');
const { parseCsv } = require('./csv');

const BOOKINGS_CSV = 'buchungen.csv';
const PROJECTS_CSV = 'projekte.csv';

const COLUMNS = ['Id', 'Status', 'Datum', 'Stunden', 'Stundenart', 'Ziel', 'Ort', 'TextRechnung', 'TextIntern',
  'Kunde', 'Projekt', 'SapNr', 'SapStatus', 'Erstellt', 'SapStunden', 'SapTexte'];
const STATUS = ['lokal', 'übertragen', 'sap', 'löschen', 'ändern'];

// Stundenart ↔ SAP-Lohnart (AWART)
const KIND_OF_AWART = data.settings.sap?.kinds || {};
const WORK_KINDS = ['fakturiert', 'nicht fakturiert', 'Reise'];
const kindOf = awart => KIND_OF_AWART[awart] || `Abwesenheit ${awart || ''}`.trim();
// Ältere Zeilen „Abwesenheit <Lohnart>“ auf den heutigen Namen bringen, sobald die Lohnart einen hat
const normKind = k => { const m = /^Abwesenheit (\d{4})$/.exec(k || ''); return m && KIND_OF_AWART[m[1]] ? KIND_OF_AWART[m[1]] : k; };

// --- Projektliste ---------------------------------------------------------
function targetKey(p) { return [p.ProjektID, p.Arbeitspaket, p.Rollencode].join('|'); }

function loadProjects() {
  return parseCsv(data.read(PROJECTS_CSV), ';', true).map(r => ({
    key: targetKey(r),
    customer: r.Kunde,
    projectId: r.ProjektID,
    project: r.Projekt,
    salesOrder: r.Kundenauftrag,
    lead: r.Projektleiter,
    phase: r.Phase,
    activity: r.Aktivitaet,
    assignment: r.Arbeitspaket,
    role: r.Rolle,
    roleCode: r.Rollencode,
    billable: r.Fakturierbar === 'X',
    unbillable: r.NichtFakturierbar === 'X',
    locations: r.Orte.split('|').map(s => s.trim()).filter(Boolean),
  }));
}
const projectMap = () => new Map(loadProjects().map(p => [p.key, p]));

// --- Zeile <-> Buchung ----------------------------------------------------
const parseTexts = v => { try { const t = v ? JSON.parse(v) : null; return Array.isArray(t) && t.length === 2 ? t.map(String) : null; } catch (e) { return null; } };

// Vorgemerkte Änderung einer SAP-Buchung: Dauer und/oder Texte weichen vom Stand in SAP ab
const textChanged = b => !!b.sapTexts && (b.sapTexts[0] !== (b.descInvoice || '') || b.sapTexts[1] !== (b.descInternal || ''));
const hoursChanged = b => b.sapHours != null && Math.abs(b.sapHours - b.hours) > 1e-9;
// Status nach einer Vormerkung neu bestimmen: noch etwas offen → ändern, sonst wieder sap (Vormerkfelder leeren)
function settle(b) {
  if (!textChanged(b)) b.sapTexts = null;
  if (!hoursChanged(b)) b.sapHours = null;
  if (b.sapTexts || b.sapHours != null) { b.status = 'ändern'; if (b.sapHours == null) b.sapHours = b.hours; }
  else b.status = 'sap';
}
// Zurück auf den Stand in SAP (Dauer und Texte)
function revert(b) {
  if (b.sapHours != null) b.hours = b.sapHours;
  if (b.sapTexts) [b.descInvoice, b.descInternal] = b.sapTexts;
  b.sapHours = null; b.sapTexts = null; b.status = 'sap';
}
const num = s => {
  const v = parseFloat(String(s ?? '').replace(',', '.'));
  return Number.isFinite(v) ? v : 0;
};
const fmt = n => (n ? n.toFixed(2).replace('.', ',') : '');

// Buchung so, wie Oberfläche und Skripte sie sehen (inkl. abgeleiteter Felder)
function fromRow(r, projects) {
  const hours = num(r.Stunden);
  const kind = normKind(r.Stundenart) || 'fakturiert';
  const p = projects.get(r.Ziel);
  return {
    id: r.Id,
    status: STATUS.includes(r.Status) ? r.Status : 'lokal',
    source: r.Erstellt ? 'lokal' : 'sap',
    date: r.Datum,
    start: 0,
    hours,
    kind,
    billable: kind === 'fakturiert',
    target: r.Ziel,
    location: r.Ort,
    descInvoice: r.TextRechnung,
    descInternal: r.TextIntern,
    customer: p ? p.customer : r.Kunde,
    projectId: p ? p.projectId : '',
    project: p ? p.project : r.Projekt,
    assignment: p ? p.assignment : '',
    role: p ? p.role : '',
    invoiced: kind === 'fakturiert' ? hours : 0,
    unbilled: kind === 'nicht fakturiert' ? hours : 0,
    travel: kind === 'Reise' ? hours : 0,
    absence: WORK_KINDS.includes(kind) ? 0 : hours,
    created: r.Erstellt,
    sapNo: r.SapNr || '',
    sapStatus: r.SapStatus || '',
    sapHours: r.SapStunden === '' || r.SapStunden == null ? null : num(r.SapStunden), // nur bei Status „ändern“
    sapTexts: parseTexts(r.SapTexte), // [Rechnung, Intern] in SAP – nur bei vorgemerkter Textänderung
  };
}

function toRow(b, projects) {
  const p = projects.get(b.target);
  return {
    Id: b.id, Status: b.status, Datum: b.date, Stunden: fmt(b.hours), Stundenart: b.kind,
    Ziel: b.target || '', Ort: b.location || '', TextRechnung: b.descInvoice || '', TextIntern: b.descInternal || '',
    Kunde: p ? p.customer : (b.customer || ''), Projekt: p ? p.project : (b.project || ''),
    SapNr: b.sapNo || '', SapStatus: b.sapStatus || '', Erstellt: b.created || '',
    SapStunden: b.status === 'ändern' && b.sapHours != null ? fmt(b.sapHours) || '0' : '',
    SapTexte: b.status === 'ändern' && b.sapTexts ? JSON.stringify(b.sapTexts) : '',
  };
}

// --- Laden / Speichern ------------------------------------------------------
function cell(v) {
  v = v == null ? '' : String(v);
  return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

// Reihenfolge im Tag ist egal: SAP-Buchungen nach SAP-Nr., danach eigene nach Anlage; lückenlos ab 0 h.
function order(a, b) {
  return a.date.localeCompare(b.date) || (a.sapNo ? 0 : 1) - (b.sapNo ? 0 : 1)
    || a.sapNo.localeCompare(b.sapNo) || String(a.created).localeCompare(String(b.created)) || a.id.localeCompare(b.id);
}
function stack(bookings) {
  const sorted = [...bookings].sort(order);
  let day = null, t = 0;
  for (const b of sorted) {
    if (b.date !== day) { day = b.date; t = 0; }
    b.start = t;
    t += b.hours;
  }
  return sorted;
}

function load(projects = projectMap()) {
  const rows = parseCsv(data.read(BOOKINGS_CSV), ';', true);
  if (rows.some(r => !r.Id || !STATUS.includes(r.Status) || !r.Datum || !r.Stunden))
    throw Error('Unvollständige Buchung. Datei und Synchronisation prüfen.');
  return stack(rows.map(r => fromRow(r, projects)));
}

function save(bookings, projects = projectMap()) {
  const sorted = stack(bookings);
  const text = '﻿' + [COLUMNS.join(';'), ...sorted.map(b => {
    const r = toRow(b, projects);
    return COLUMNS.map(c => cell(r[c])).join(';');
  })].join('\r\n') + '\r\n';
  data.write(BOOKINGS_CSV, text);
}

// Lokale Buchungen aus der Oberfläche übernehmen; Buchungen mit anderem Status bleiben unangetastet.
function saveLocal(localList) {
  const projects = projectMap();
  const all = load(projects);
  const fixed = all.filter(b => b.status !== 'lokal');
  const fixedIds = new Set(fixed.map(b => b.id));
  const prev = new Map(all.map(b => [b.id, b]));
  for (const e of localList) {
    if (!e || typeof e.id !== 'string') throw new Error('Eintrag ohne id.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) throw new Error(`Ungültiges Datum in ${e.id}.`);
    if (!(e.hours > 0)) throw new Error(`Stunden müssen > 0 sein (${e.id}).`);
    if (!projects.has(e.target)) throw new Error(`Unbekanntes Ziel in ${e.id}.`);
  }
  const local = localList.filter(e => !fixedIds.has(e.id)).map(e => ({
    id: e.id, status: 'lokal', date: e.date, hours: num(e.hours),
    // Teilzeit/Reise (z. B. aus einer verschobenen SAP-Buchung) bleiben, sonst entscheidet „fakturierbar“
    kind: ['Teilzeit', 'Reise'].includes(e.kind) ? e.kind : e.billable ? 'fakturiert' : 'nicht fakturiert',
    target: e.target, location: e.location || '', descInvoice: e.descInvoice || '', descInternal: e.descInternal || '',
    sapNo: '', sapStatus: '', created: e.created || (prev.get(e.id) || {}).created || new Date().toISOString(),
  }));
  save([...fixed, ...local], projects);
  return local.length;
}

// Nach dem Übertragen. lines: [{ ids, sapNo, sapStatus }] vom direkten Schreibweg → Zeilen einer SAP-Buchung
// werden zu einer Zeile zusammengelegt und sind sofort `sap`. ids ohne SAP-Nr. (Oberflächen-Weg) → `übertragen`.
function markTransferred(ids = [], lines = [], updates = []) {
  const all = load();
  const byId = new Map(all.map(b => [b.id, b]));
  const drop = new Set();
  let n = 0;
  for (const l of lines) {
    const rows = (l.ids || []).map(id => byId.get(id)).filter(b => b && b.status === 'lokal');
    if (!rows.length || !l.sapNo) continue;
    const [first, ...rest] = rows;
    first.hours = rows.reduce((t, b) => t + b.hours, 0);
    Object.assign(first, { status: 'sap', sapNo: l.sapNo, sapStatus: l.sapStatus || '20' });
    rest.forEach(b => drop.add(b));
    n += rows.length;
  }
  for (const id of ids) {
    const b = byId.get(id);
    if (b && b.status === 'lokal') { b.status = 'übertragen'; n++; }
  }
  // Dauer per Update geändert: { id, sapNo (ggf. neu), sapStatus }
  for (const u of updates) {
    const b = byId.get(u.id);
    if (!b || b.status !== 'ändern') continue;
    Object.assign(b, { status: 'sap', sapHours: null, sapTexts: null, sapNo: u.sapNo || b.sapNo, sapStatus: u.sapStatus || b.sapStatus });
    n++;
  }
  save(all.filter(b => !drop.has(b)));
  return n;
}

// SAP-Buchungen zum Löschen vormerken (mark = true) oder die Vormerkung aufheben (mark = false).
// Nur freigegebene, noch nicht genehmigte Buchungen (SAP-Status 10/20) lassen sich löschen.
function markDelete(ids, mark) {
  const set = new Set(ids);
  const all = load();
  let count = 0;
  const refused = [];
  for (const b of all) {
    if (!set.has(b.id)) continue;
    if (mark && b.status === 'ändern') revert(b);
    if (mark && b.status === 'sap' && b.sapNo) {
      if (!['10', '20'].includes(String(b.sapStatus))) { refused.push(b.id); continue; }
      b.status = 'löschen'; count++;
    } else if (!mark && b.status === 'löschen') { b.status = 'sap'; count++; }
  }
  // Vormerkung aufgehoben → zugehörige Kopie einer Verschiebung (noch lokal) entfällt
  const undone = new Set(all.filter(b => set.has(b.id) && b.status === 'sap').map(b => 'move-' + b.sapNo));
  save(all.filter(b => !(undone.has(b.id) && b.status === 'lokal')));
  return { count, refused };
}

// SAP-Buchung ändern (vormerken): auf einen anderen Tag verschieben und/oder die Dauer ändern. Das Original wird zum
// Löschen vorgemerkt, eine lokale Kopie (Id move-<SapNr>) mit neuem Tag/neuer Dauer angelegt. Beim Übertragen:
// Original löschen + Kopie anlegen. Zurück auf Tag und Dauer des Originals hebt beides auf.
// target (optional): auf ein anderes Projekt umbuchen – wie Verschieben: SAP-Zeile löschen + lokale Kopie mit neuem Ziel
function markMove(id, date, hours, target) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Datum fehlt.');
  if (hours != null && !(hours > 0 && Math.abs(hours * 4 - Math.round(hours * 4)) < 1e-9)) throw new Error('Dauer ungültig (Raster 0,25 h).');
  const projects = projectMap();
  const all = load(projects);
  const b = all.find(x => x.id === id);
  if (!b || !b.sapNo || !['sap', 'löschen', 'ändern'].includes(b.status)) throw new Error('Nur SAP-Buchungen lassen sich so ändern.');
  if (!['10', '20'].includes(String(b.sapStatus))) throw new Error('Schon genehmigt – in SAP nicht mehr änderbar.');
  if (!projects.has(b.target)) throw new Error('Kein buchbares Ziel (Abwesenheit oder altes Projekt) – nicht verschiebbar.');
  const copyId = 'move-' + b.sapNo;
  let rest = all.filter(x => !(x.id === copyId && x.status === 'lokal'));
  // Ausgangslage = Stand in SAP (eine vorgemerkte Dauer-Änderung zählt nicht; vorgemerkte Texte bleiben)
  const texts = [b.descInvoice, b.descInternal];
  const sapHours = b.sapHours ?? b.hours;
  const newHours = hours == null ? (rest.find(x => x.id === copyId) || { hours: sapHours }).hours : hours;
  if (target && !projects.has(target)) throw new Error('Unbekanntes Zielprojekt.');
  if (target && target !== b.target) {
    const p = projects.get(target);
    // Abrechnung an die Rolle des neuen Ziels anpassen (Teilzeit/Reise bleiben)
    let kind = b.kind;
    if (kind === 'fakturiert' && !p.billable) kind = 'nicht fakturiert';
    if (kind === 'nicht fakturiert' && !p.unbillable && p.billable) kind = 'fakturiert';
    const pendingHours = b.hours;
    revert(b);
    b.status = 'löschen';
    rest.push({ id: copyId, status: 'lokal', date, hours: hours ?? pendingHours, kind, target,
      location: p.locations.includes(b.location) ? b.location : (p.locations.includes('Remote') ? 'Remote' : (p.locations[0] || '')),
      descInvoice: texts[0], descInternal: texts[1], sapNo: '', sapStatus: '', created: new Date().toISOString() });
    save(rest, projects);
    return { moved: true, copyId, retargeted: true };
  }
  // gleicher Tag → Update der SAP-Zeile (wie in der App), kein Löschen/Neuanlegen
  if (date === b.date) {
    Object.assign(b, { hours: newHours, sapHours });
    settle(b);
    save(rest, projects);
    return { moved: b.status === 'ändern', updated: b.status === 'ändern' };
  }
  revert(b);
  b.status = 'löschen';
  rest.push({ id: copyId, status: 'lokal', date, hours: newHours, kind: b.kind, target: b.target, location: b.location,
    descInvoice: texts[0], descInternal: texts[1], sapNo: '', sapStatus: '', created: new Date().toISOString() });
  save(rest, projects);
  return { moved: true, copyId };
}

// Texte einer SAP-Buchung ändern (vormerken): Rechnungs- und/oder interner Text. Der Stand in SAP wird in SapTexte gemerkt;
// beim Übertragen schickt tools/sap-write.js ein Update mit den neuen Texten. Zurück auf den SAP-Text hebt die Vormerkung auf.
function markText(id, descInvoice, descInternal) {
  const projects = projectMap();
  const all = load(projects);
  const b = all.find(x => x.id === id);
  if (!b || !b.sapNo || !['sap', 'ändern'].includes(b.status)) throw new Error('Nur SAP-Buchungen lassen sich so ändern.');
  if (!['10', '20'].includes(String(b.sapStatus))) throw new Error('Schon genehmigt – in SAP nicht mehr änderbar.');
  if (descInvoice != null && !String(descInvoice).trim()) throw new Error('Rechnungstext darf nicht leer sein.');
  if (!b.sapTexts) b.sapTexts = [b.descInvoice || '', b.descInternal || ''];
  if (descInvoice != null) b.descInvoice = String(descInvoice);
  if (descInternal != null) b.descInternal = String(descInternal);
  settle(b);
  save(all, projects);
  return { status: b.status };
}

// --- Synchronisation mit der SAP-Time-Entry-App --------------------------------
// rows aus tools/sap-read.js: [SapNr, Datum, Std, Stundenart, SapStatus, Kundenauftrag, Projekt, Kunde,
//                             Arbeitspaket, Leistungsart, VistaRolle, Ort, TextRechnung, TextIntern]
// Im Zeitraum from..to ist SAP maßgeblich: Buchungen werden über die SAP-Nr. abgeglichen und aktualisiert,
// neue angelegt, in SAP gelöschte entfernt. Lokale (noch nicht übertragene) Buchungen bleiben unberührt.
const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

function syncSap(from, to, rows) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new Error('from/to fehlen.');
  const projects = loadProjects();
  const pmap = new Map(projects.map(p => [p.key, p]));
  const inRange = b => b.date >= from && b.date <= to;
  const all = load(pmap);
  const bySap = new Map(all.filter(b => b.sapNo).map(b => [b.sapNo, b]));
  const seen = new Set();
  const fresh = [];
  let updated = 0;

  for (const r of rows) {
    const [sapNo, date, hours, awart, sapStatus, salesOrder, project, customer, assignment, lstar, vista, location, text, intText] = r;
    const roleCode = vista ? `${lstar}-${vista}` : lstar;
    const t = projects.find(p => p.roleCode === roleCode && p.salesOrder === salesOrder && p.assignment === assignment)
      || projects.find(p => p.roleCode === roleCode && p.project === project && p.assignment === assignment);
    const s = {
      date, hours: Number(hours), kind: kindOf(awart), location: location || '',
      descInvoice: text || '', descInternal: intText || '', customer: customer || '', project: project || 'Abwesenheit',
      sapNo, sapStatus,
    };
    // Abgleich: SAP-Nr.; sonst eine über die Oberfläche übertragene Buchung (Tag + Ziel + Art + Stunden + Text)
    let b = bySap.get(sapNo);
    if (!b) b = all.find(x => x.status === 'übertragen' && !x.sapNo && !seen.has(x) && x.date === date
      && t && x.target === t.key && x.kind === s.kind && Math.abs(x.hours - s.hours) < 0.01 && norm(x.descInvoice) === norm(s.descInvoice));
    if (b) {
      if (b.status === 'ändern') {
        // vorgemerkte Dauer/Texte, die SAP noch nicht hat, behalten; SAP-Stand neu merken
        const keep = { hours: b.hours, descInvoice: b.descInvoice, descInternal: b.descInternal, texts: !!b.sapTexts };
        Object.assign(b, s, { target: t ? t.key : b.target, sapHours: s.hours, sapTexts: null });
        b.hours = keep.hours;
        if (keep.texts) {
          b.sapTexts = [s.descInvoice, s.descInternal];
          b.descInvoice = keep.descInvoice; b.descInternal = keep.descInternal;
        }
        settle(b);
      } else {
        Object.assign(b, s, { target: t ? t.key : b.target, status: b.status === 'löschen' ? 'löschen' : 'sap', sapHours: null, sapTexts: null });
      }
      updated++;
    } else {
      b = { id: 'sap-' + sapNo, status: 'sap', ...s, target: t ? t.key : '', created: '' };
      fresh.push(b);
    }
    seen.add(b);
  }
  // Im Zeitraum entfernen: Buchungen mit SAP-Nr., die SAP nicht mehr kennt (dort gelöscht),
  // und reine SAP-Zeilen ohne SAP-Nr. (Altbestand aus dem BW-Export)
  const removed = all.filter(b => inRange(b) && !seen.has(b) && (b.sapNo || (!b.created && b.status === 'sap')));
  const gone = new Set(removed);
  const result = [...all.filter(b => !gone.has(b)), ...fresh];
  save(result, pmap);
  return { from, to, sapRows: rows.length, newSap: fresh.length, matched: updated,
    deleted: removed.filter(b => b.sapNo).length, replacedLegacy: removed.filter(b => !b.sapNo).length,
    openLocal: result.filter(b => b.status === 'lokal').length, waiting: result.filter(b => b.status === 'übertragen').length,
    toDelete: result.filter(b => b.status === 'löschen').length, toUpdate: result.filter(b => b.status === 'ändern').length };
}

module.exports = { BOOKINGS_CSV, COLUMNS, KIND_OF_AWART, loadProjects, load, save, saveLocal, markTransferred, markDelete, markMove, markText, syncSap };

},
  './calendar': (module, require) => {
// Arbeitskalender aus SAP („My Timesheet“, WorkCalendarCollection): Soll-Stunden und Feiertage je Tag.
// Wird beim Sync mitgelesen und in kalender.csv gespeichert.
// Wo SAP einen Tag kennt, gilt sein Soll; sonst rechnet lib/analysis.js mit den Feiertagen Baden-Württemberg.
const data = require('./data');
const { parseCsv } = require('./csv');

const CALENDAR_CSV = 'kalender.csv';
let cache = null;

// → Map Datum → { soll, holiday }
function load() {
  return cache || refresh();
}
function refresh() {
  const rows = parseCsv(data.read(CALENDAR_CSV), ';', true);
  return cache = new Map(rows.map(r => [r.Datum, { soll: parseFloat(String(r.Soll).replace(',', '.')) || 0, holiday: r.Feiertag || '' }]));
}

// rows: [[Datum, Soll, Feiertag], ...] aus SAP; überschreibt die Tage des Zeitraums
function merge(rows) {
  const cal = new Map(refresh());
  let changed = 0;
  for (const [date, soll, holiday] of rows) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const v = { soll: Number(soll) || 0, holiday: holiday || '' };
    const old = cal.get(date);
    if (!old || old.soll !== v.soll || old.holiday !== v.holiday) changed++;
    cal.set(date, v);
  }
  const cell = s => (/[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
  const lines = [...cal.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([d, v]) => `${d};${String(v.soll).replace('.', ',')};${cell(v.holiday)}`);
  data.write(CALENDAR_CSV, '\uFEFF' + ['Datum;Soll;Feiertag', ...lines].join('\r\n') + '\r\n');
  cache = cal;
  return { days: rows.length, changed };
}

module.exports = { CALENDAR_CSV, load, refresh, merge };

},
  './analysis': (module, require) => {
// Auswertung der Buchungen: Billable-Quote und Rollstunden.
// Regeln (01.12.2026):
//   Soll       8 h je Werktag (Mo–Fr), Feiertage Baden-Württemberg 0 h, Heiligabend/Silvester 4 h, abzüglich
//              Teilzeit gemäß lokaler Zuordnung; nur bis heute.
//   Quote      (fakturiert + Reise an Soll-Tagen) / (Soll − Abwesenheit); Abwesenheit = Urlaub, Krank … (ohne Teilzeit)
//              Reise zählt nur auf Kundenprojekten; interne Reisen (Projekt „I-…“) zählen wie nicht fakturiert.
//   Roll       an freien Tagen (Wochenende, Feiertag mit 0 h Soll): fakturierte Stunden + internationale Reise
//              (höchstens 8 h je Tag); Inlandsfahrten und nicht fakturierte Stunden zählen nicht. Alles in Stunden (HR-Tage × 8),
//              abgeglichen mit den genehmigten Buchungen aus rollstunden.csv (SuccessFactors-Zeitkonto).
//              Vor 2026 (Altverfahren per Excel) gilt genehmigt = gearbeitet.
//   FZV        Freizeitverlust (03.12.2026): an Soll-Tagen fakturiert + Reise über (Soll − Teilzeit − Abwesenheit),
//              also nur Billable-Überstunden; Admin/Schulung (nicht fakturiert) erzeugen keinen FZV.
//              Vorausbuchungen (FORECAST, lib/forecast.js) zählen nicht – nicht gearbeitet, nur vorab gebucht.
//   FZA        Freizeitausgleich: nicht fakturierte Buchung mit Rechnungstext „FZA …“; zählt wie Abwesenheit (senkt das Soll).
//   Saldo      je Kalenderjahr Σ FZV − Σ FZA (bis heute).
const data = require('./data');
const { parseCsv } = require('./csv');
const store = require('./store');
const calendar = require('./calendar');
const { isForecast } = require('./forecast');
// Feiertagsname: SAP-Kalender, sonst Baden-Württemberg
const holidayName = date => (calendar.load().get(date) || {}).holiday || (holidays(+date.slice(0, 4)).get(date) || {}).name || '';

const ROLL_CSV = 'rollstunden.csv';
const DAY = 864e5;
const iso = d => d.toISOString().slice(0, 10);
const addDays = (s, n) => iso(new Date(Date.parse(s + 'T00:00:00Z') + n * DAY));
const weekday = s => (new Date(s + 'T00:00:00Z').getUTCDay() + 6) % 7; // 0 = Montag
const mondayOf = s => addDays(s, -weekday(s));
const isoWeek = s => { // ISO-Kalenderwoche: Woche gehört zum Jahr ihres Donnerstags
  const thu = new Date(Date.parse(s + 'T00:00:00Z') + (3 - weekday(s)) * DAY);
  const y = thu.getUTCFullYear();
  return { year: y, week: 1 + Math.floor((thu - Date.UTC(y, 0, 1)) / DAY / 7) };
};

// --- Feiertage Baden-Württemberg -------------------------------------------------
function easter(y) { // Gauß/Anonymous Gregorian
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(new Date(Date.UTC(y, month - 1, day)));
}
const holidayCache = new Map();
function holidays(y) { // Datum → { name, soll }
  if (holidayCache.has(y)) return holidayCache.get(y);
  const e = easter(y);
  const list = [
    [`${y}-01-01`, 'Neujahr', 0], [`${y}-01-06`, 'Heilige Drei Könige', 0], [addDays(e, -2), 'Karfreitag', 0],
    [addDays(e, 1), 'Ostermontag', 0], [`${y}-05-01`, 'Tag der Arbeit', 0], [addDays(e, 39), 'Christi Himmelfahrt', 0],
    [addDays(e, 50), 'Pfingstmontag', 0], [addDays(e, 60), 'Fronleichnam', 0], [`${y}-10-03`, 'Tag der Deutschen Einheit', 0],
    [`${y}-11-01`, 'Allerheiligen', 0], [`${y}-12-24`, 'Heiligabend', 4], [`${y}-12-25`, '1. Weihnachtstag', 0],
    [`${y}-12-26`, '2. Weihnachtstag', 0], [`${y}-12-31`, 'Silvester', 4],
  ];
  const m = new Map(list.map(([d, name, soll]) => [d, { name, soll }]));
  holidayCache.set(y, m);
  return m;
}
// Soll-Stunden eines Tages: laut SAP-Kalender (kalender.csv), sonst Wochenende 0, Feiertag BW 0 bzw. 4, sonst 8
function sollOf(date) {
  const cal = calendar.load().get(date);
  if (cal) return cal.soll;
  if (weekday(date) >= 5) return 0;
  const h = holidays(+date.slice(0, 4)).get(date);
  return h ? h.soll : 8;
}

// --- Rollstunden (genehmigt, aus SuccessFactors) ------------------------------------
// rollstunden.csv: Datum;Tage;Art;Gebucht;SaldoNach;RequestId;Kommentar
//   Datum = gearbeiteter Tag (Altdaten aus dem Roll-Stunden-Tool: Samstag der Woche); leer = im Export ohne Datum
//   → wird über die Stunden einem freien Arbeitstag vor dem Buchungsdatum zugeordnet. Tage < 0 = genommen (Leave Booking).
function loadRoll() {
  const num = s => parseFloat(String(s || '').replace(',', '.')) || 0;
  return parseCsv(data.read(ROLL_CSV), ';', true).map(r => ({
    date: r.Datum, days: num(r.Tage), kind: r.Art, posted: r.Gebucht, balanceAfter: r.SaldoNach === '' ? null : num(r.SaldoNach),
    requestId: r.RequestId, comment: r.Kommentar,
  }));
}

// Internationale Reise: Ort „Others“ oder konfigurierter Begriff im Text.
// Reise auf Kundenkosten: Kundenauftrag (Projekt-ID „C-…“); Altbuchungen ohne Ziel: Kunde außerhalb von cbs.
const isCustomerTravel = b => {
  const id = String(b.target || '').split('|')[0];
  return id ? !id.startsWith('I-') : !/^cbs\b/i.test(b.customer || '');
};
const isIntlTravel = b => b.kind === 'Reise' && (/^others$/i.test(b.location || '')
  || `${b.descInvoice} ${b.descInternal}`.toLowerCase().split(/\W+/).some(w => travelKeywords.has(w)));
const travelKeywords = new Set(data.settings.travelKeywords.map(w => w.toLowerCase()));
const TRAVEL_CAP = 8; // internationale Reise an freien Tagen: höchstens 8 h je Tag
// FZA: nicht fakturiert mit Rechnungstext „FZA“ (wie früher im Excel)
const isFza = b => b.kind === 'nicht fakturiert' && /^\s*FZA\b/i.test(b.descInvoice || '');
const ASSUME_BEFORE = '2026-01-01'; // davor: genehmigte Rollstunden = gearbeitete (Altverfahren)

// Auswertung für alle Wochen mit Buchungen bis heute (bzw. bis `until`)
function analyse({ until = iso(new Date()) } = {}) {
  calendar.refresh();
  const bookings = store.load();
  if (!bookings.length) return { weeks: [], years: {}, roll: { entries: [] } };
  const first = bookings.reduce((m, b) => (b.date < m ? b.date : m), bookings[0].date);
  const byDate = new Map();
  for (const b of bookings) {
    if (!byDate.has(b.date)) byDate.set(b.date, []);
    byDate.get(b.date).push(b);
  }

  // Tage: Soll-Tage (Billable-Quote) und freie Tage (Rollstunden-Kandidaten)
  const days = new Map();
  const lastBooking = bookings.reduce((m, b) => (b.date > m ? b.date : m), first);
  const endDate = lastBooking > until ? lastBooking : until;
  for (let date = mondayOf(first); date <= addDays(mondayOf(endDate), 6); date = addDays(date, 1)) {
    const soll = sollOf(date);
    const list = date <= until ? byDate.get(date) || [] : []; // künftige Tage zählen noch nicht
    const day = { date, soll: date <= until ? soll : 0, holiday: holidayName(date),
      billable: 0, travel: 0, unbilled: 0, absence: 0, teilzeit: 0, fza: 0, fzv: 0, forecast: 0, offBillable: 0, offTravel: 0, offTravelIntl: 0, offOther: 0, rollHours: 0, approved: 0 };
    for (const b of list) {
      const h = b.hours;
      if (soll > 0) {
        if (isFza(b)) { day.fza += h; day.absence += h; } // genommener Freizeitausgleich
        else if (b.kind === 'fakturiert') { day.billable += h; if (isForecast(b)) day.forecast += h; }
        else if (b.kind === 'Reise') { if (isCustomerTravel(b)) day.travel += h; else day.unbilled += h; }
        else if (b.kind === 'nicht fakturiert') day.unbilled += h;
        else if (b.kind === 'Teilzeit') day.teilzeit += h; // verringert das Soll, keine Abwesenheit
        else day.absence += h;
      } else if (b.kind === 'fakturiert') { if (!isForecast(b)) day.offBillable += h; } // Vorausbuchung = keine Rollstunde
      else if (b.kind === 'Reise') { day.offTravel += h; if (isIntlTravel(b)) day.offTravelIntl += h; }
      else if (b.kind === 'nicht fakturiert') day.offOther += h;
    }
    day.soll = Math.max(0, day.soll - day.teilzeit);
    // Abwesenheit höchstens bis zum verbleibenden Soll (z. B. Urlaub + Teilzeit am selben Tag), sonst wird der Nenner zu klein
    day.absenceRaw = day.absence;
    day.absence = Math.min(day.absence, day.soll);
    if (day.soll > 0) day.fzv = Math.max(0, day.billable - day.forecast + day.travel - (day.soll - day.absence));
    day.rollHours = day.offBillable + Math.min(day.offTravelIntl, TRAVEL_CAP);
    days.set(date, day);
  }

  // Genehmigte Rollstunden den Tagen zuordnen; ohne Datum: jüngster noch offener freier Tag mit gleichen Stunden vor der Buchung
  const roll = loadRoll();
  const covered = new Map();
  for (const r of roll) if (r.days > 0 && r.date && days.has(r.date)) {
    days.get(r.date).approved += r.days;
    covered.set(r.date, (covered.get(r.date) || 0) + r.days * 8);
  }
  for (const r of roll) if (r.days > 0 && !r.date) {
    const cand = [...days.values()].reverse().find(d => d.date < r.posted && d.rollHours > 0 // jüngster passender Tag
      && Math.abs(d.rollHours - (covered.get(d.date) || 0) - r.days * 8) < 0.01);
    if (cand) { r.matchedDate = cand.date; cand.approved += r.days; covered.set(cand.date, (covered.get(cand.date) || 0) + r.days * 8); }
  }

  // Vor 2026 lief die Genehmigung über ein Excel-/Altverfahren: dort gilt genehmigt = gearbeitet (01.12.2026)
  for (const d of days.values()) if (d.date < ASSUME_BEFORE) { d.approved = d.rollHours / 8; d.assumed = true; }

  // Wochen
  const weeks = [];
  for (let mon = mondayOf(first); mon <= mondayOf(endDate); mon = addDays(mon, 7)) {
    const ds = [0, 1, 2, 3, 4, 5, 6].map(i => days.get(addDays(mon, i)));
    const w = { monday: mon, ...isoWeek(mon), future: mon > until, days: ds };
    for (const k of ['soll', 'billable', 'travel', 'unbilled', 'absence', 'teilzeit', 'fzv', 'fza', 'offBillable', 'offTravel', 'offTravelIntl', 'offOther', 'rollHours'])
      w[k] = ds.reduce((t, d) => t + d[k], 0);
    w.rollWorkedDays = w.rollHours / 8;
    w.rollApprovedDays = ds.reduce((t, d) => t + d.approved, 0);
    w.rollCheck = Math.abs(w.rollWorkedDays - w.rollApprovedDays) < 0.01 ? 'ok' : w.rollWorkedDays > w.rollApprovedDays ? 'fehlt' : 'zu viel';
    w.assumed = ds.every(d => d.assumed);
    w.ratio = ratio(w);
    weeks.push(w);
  }

  // Jahre und Monate (nach Kalendertag)
  const sumKeys = ['soll', 'billable', 'travel', 'unbilled', 'absence', 'teilzeit', 'fzv', 'fza', 'offBillable', 'offTravelIntl', 'rollHours', 'approved'];
  const group = keyOf => {
    const m = {};
    for (const d of days.values()) {
      if (d.date > until && !d.approved) continue;
      const g = (m[keyOf(d.date)] = m[keyOf(d.date)] || Object.fromEntries(sumKeys.map(k => [k, 0])));
      for (const k of sumKeys) g[k] += d[k];
    }
    for (const g of Object.values(m)) { g.ratio = ratio(g); g.rollWorkedDays = g.rollHours / 8; g.rollApprovedDays = g.approved; g.saldo = g.fzv - g.fza; }
    return m;
  };
  const years = group(d => d.slice(0, 4));
  const months = group(d => d.slice(0, 7));

  // Kontostand: Saldo nach der letzten Buchung (gleicher Buchungstag → höchster Saldo, Buchungen kommen gesammelt)
  const lastWithBalance = roll.filter(r => r.balanceAfter != null)
    .sort((a, b) => String(a.posted).localeCompare(String(b.posted)) || a.balanceAfter - b.balanceAfter).pop();
  return {
    until, weeks, years, months,
    roll: { entries: roll, balance: lastWithBalance ? lastWithBalance.balanceAfter : null,
      balanceAsOf: lastWithBalance ? lastWithBalance.posted : null,
      approvedDays: roll.filter(r => r.days > 0).reduce((t, r) => t + r.days, 0),
      takenDays: -roll.filter(r => r.days < 0).reduce((t, r) => t + r.days, 0),
      unmatched: roll.filter(r => r.days > 0 && !r.date && !r.matchedDate) },
  };
}

// Billable-Quote: (fakturiert + Reise an Soll-Tagen) / (Soll − Abwesenheit)
function ratio(x) { return x.soll - x.absence > 0 ? (x.billable + x.travel) / (x.soll - x.absence) : 0; }

module.exports = { analyse, sollOf, holidays, isoWeek, mondayOf, isIntlTravel, isCustomerTravel, isFza, ROLL_CSV };

},
  './budget': (module, require) => {
// Budget aus Vorausbuchungen.
//   Vorausbuchung  Kundenbuchung ab START mit „FORECAST“ (Großbuchstaben) im internen oder Rechnungstext (lib/forecast.js) – Stunden, die beim Kunden
//                  schon abgerechnet sind, aber erst später geleistet werden. Summe je Kunde = Budget.
//   Abarbeitung    Buchung auf dem Admin-Projekt mit Suchbegriff im internen Text.
//   Ab             Nur Admin-Buchungen am oder nach dem Tag der ersten Vorausbuchung zählen (frühestens START). Tag =
//                  Anlagedatum in YATS (Spalte Erstellt), sonst das Buchungsdatum. Spalte „Ab“ in budget.csv
//                  überschreibt das.
//   Rest           Budget − Abarbeitung; > 0 = noch abzuarbeiten, < 0 = mehr abgearbeitet als vorausgebucht.
// Kunden und Suchbegriffe stehen in budget.csv; ein Kunde mit FORECAST ohne Eintrag dort wird mit seinem
// ersten Namenswort als Suchbegriff ausgewertet.
const data = require('./data');
const { parseCsv } = require('./csv');
const store = require('./store');
const { isForecast: hasForecast } = require('./forecast');

const ADMIN = data.settings.adminProject;
const START = '2026-12-01';
const isForecast = b => b.date >= START && hasForecast(b) && b.project !== ADMIN;
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function loadConfig() {
  const list = v => String(v || '').split('|').map(s => s.trim()).filter(Boolean);
  return parseCsv(data.read('budget.csv'), ';', true).map(r => ({ name: r.Budget, customers: list(r.Kunden),
    terms: list(r.Suchbegriffe), from: (r.Ab || '').trim() }));
}

function analyse() {
  const entries = store.load().filter(b => b.status !== 'löschen');
  const config = loadConfig();
  const groups = new Map();
  const groupOf = b => {
    const c = config.find(g => g.customers.some(k => (b.customer || '').includes(k)));
    const name = c ? c.name : b.customer;
    if (!groups.has(name)) groups.set(name, c || { name, customers: [b.customer], terms: [String(b.customer).split(/[\s-]/)[0]], from: '' });
    return groups.get(name);
  };
  for (const f of entries.filter(isForecast)) (groupOf(f).forecasts ||= []).push(f);
  const admin = entries.filter(b => b.project === ADMIN);
  const today = new Date().toISOString().slice(0, 10);
  const sum = l => Math.round(l.reduce((t, b) => t + b.hours, 0) * 100) / 100;
  const row = b => ({ id: b.id, date: b.date, hours: b.hours, status: b.status, customer: b.customer, project: b.project,
    text: b.descInvoice, internal: b.descInternal, created: b.created || '' });
  const budgets = [...groups.values()].map(g => {
    const booked = b => (b.created ? String(b.created).slice(0, 10) : b.date);
    const first = g.from || g.forecasts.map(booked).sort()[0];
    const from = first > START ? first : START;
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${g.terms.map(esc).join('|')})(?![\\p{L}\\p{N}])`, 'u');
    const hits = admin.filter(b => re.test(b.descInternal || ''));
    const used = hits.filter(b => b.date >= from);
    const before = hits.filter(b => b.date < from);
    // Verlauf: Budget kommt mit dem Buchungsdatum der Vorausbuchung, Abarbeitung mit dem Datum der Admin-Buchung
    const events = [...g.forecasts.map(b => [b.date, b.hours, 0]), ...used.map(b => [b.date, 0, b.hours])]
      .sort((a, b) => a[0].localeCompare(b[0]));
    let budget = 0, done = 0;
    const timeline = events.map(([date, plus, minus]) => ({ date, budget: budget += plus, done: done += minus }));
    const total = sum(g.forecasts);
    return {
      name: g.name, customers: [...new Set(g.forecasts.map(b => b.customer))], terms: g.terms, from,
      budget: total, used: sum(used), rest: Math.round((total - sum(used)) * 100) / 100,
      forecasts: g.forecasts.sort((a, b) => a.date.localeCompare(b.date)).map(row),
      admin: used.sort((a, b) => a.date.localeCompare(b.date)).map(row),
      before: { count: before.length, hours: sum(before) },
      timeline,
    };
  }).sort((a, b) => b.from.localeCompare(a.from));
  return { today, start: START, budgets };
}

module.exports = { analyse, loadConfig, START };

},
  './api': (module, require) => {
'use strict';
const data = require('./data');
const store = require('./store');
const analysis = require('./analysis');
const calendar = require('./calendar');
const budget = require('./budget');

function entries() {
  const year = new Date().getFullYear();
  const holidays = {}, rollApproved = {};
  for (const y of [year - 1, year, year + 1])
    for (const [day, value] of analysis.holidays(y)) holidays[day] = value;
  for (const week of analysis.analyse().weeks)
    for (const day of week.days) if (day.approved) rollApproved[day.date] = day.approved;
  return { entries: store.load(), projects: store.loadProjects(), holidays, rollApproved,
    calendar: Object.fromEntries(calendar.load()), updated: data.updated(), ...data.status() };
}

function get(url) {
  const { brands, travelKeywords, sap } = data.settings;
  switch (url.pathname) {
    case '/api/config/ui': return { brands, travelKeywords, partTimeRole: sap?.partTimeRole, sapEnabled: data.sapEnabled };
    case '/api/projects': return store.loadProjects();
    case '/api/budget': return budget.analyse();
    case '/api/analysis': return analysis.analyse({ until: url.searchParams.get('until') || undefined });
    case '/api/entries': return entries();
    case '/api/status': return data.status();
    default: throw Object.assign(Error('Unbekannte Route.'), { status: 404 });
  }
}

function update(route, body) {
  switch (route) {
    case 'PUT /api/entries': return { count: store.saveLocal(body) };
    case 'POST /api/sap-move': return store.markMove(body.id, body.date, body.hours, body.target);
    case 'POST /api/sap-text': return store.markText(body.id, body.descInvoice, body.descInternal);
    case 'POST /api/sap-delete': return store.markDelete(body.ids, body.mark !== false);
    default: throw Object.assign(Error('Unbekannte Route.'), { status: 404 });
  }
}
module.exports = { get, update };

}};
  const cache = { './data': {
    settings: {"brands":[{"match":"Wolkenwäscherei Flausch","colors":["#e4f1ff","#12437a","#287cbe","#64bdea"]},{"match":"Mondpost Knisterstern","colors":["#f2eaff","#492575","#8755bf","#b19ae4"]},{"match":"Drachengärtnerei Funkelmoos","colors":["#dbf6e9","#14523a","#218563","#58bf94"]}],"travelKeywords":["international","Flug","flight"],"adminProject":"Intern - Verwaltung"}, sapEnabled: false,
    read: name => tables[name], write(name, text) { tables[name] = text; version++; },
    updated: () => new Date(version).toISOString(), status: () => ({ warning: 'Demo · erfundene Daten im Arbeitsspeicher' }),
  }};
  function require(name) {
    if (!cache[name]) {
      const module = { exports: {} };
      modules[name](module, require);
      cache[name] = module.exports;
    }
    return cache[name];
  }
  const api = require('./api');
  window.fetch = async (path, options = {}) => {
    const url = new URL(path, location.href);
    const method = options.method || 'GET';
    try {
      if (method === 'GET' && url.pathname === '/api/sap-log') {
        const entry = { date: '2026-12-15', hours: 2.25, label: 'Himmelsfarben', text: 'Wolken sortieren' };
        return Response.json([{
          id: 'demo', started: Date.UTC(2026, 11, 15, 12), message: 'Demo · keine Verbindung zu SAP',
          delta: [entry], response: Date.UTC(2026, 11, 15, 12, 0, 1), results: [{ ...entry, ok: true }],
        }]);
      }
      if (method !== 'GET' && options.headers?.['If-Match'] !== String(version)) throw Error('Neu laden.');
      const body = method === 'GET' ? api.get(url) : api.update(method + ' ' + url.pathname, JSON.parse(options.body));
      return Response.json(body, { headers: { ETag: String(version) } });
    } catch (e) { return Response.json({ error: e.message }, { status: 400 }); }
  };
  document.addEventListener('DOMContentLoaded', () => {
    for (const id of ['sapSync', 'powerOff']) {
      const button = document.getElementById(id);
      if (button) button.hidden = true;
    }
  });
})();