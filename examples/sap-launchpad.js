'use strict';
// Fiktives, angemeldetes SAP-Launchpad für Tests und Checks der Ermittlung (tools/sap-discover.js): nur GET-Antworten.
// Optionen: loggedIn (false → 302 wie ohne Sitzung), noAccess (Zeiterfassungs-Service 403), twoApps, twoEmployees.
const TIME = '/sap/opu/odata/sap/ZZ_TIME_ENTRY/';
const EMPLOYEE = '/sap/opu/odata/sap/ZZ_EMPLOYEE/';
const OTHER_EMPLOYEE = '/sap/opu/odata/sap/ZZ_STAFF/';
const APP = '/sap/bc/ui5_ui5/sap/zz_time';
const SECOND = '/sap/bc/ui5_ui5/sap/zz_time2';

const timeMetadata = `<edmx:Edmx><edmx:DataServices><Schema Namespace="ZZ_TIME_ENTRY">
  <EntityType Name="TimeEntry"><Property Name="Pernr"/><Property Name="Counter"/><Property Name="Status"/>
    <NavigationProperty Name="TimeEntryDataFields"/><Property Name="TimeEntryOperation"/></EntityType>
  <EntityContainer Name="C"><EntitySet Name="WizardProjectMetaSet" EntityType="ZZ_TIME_ENTRY.Meta"/>
    <EntitySet Name="WorkCalendarCollection" EntityType="ZZ_TIME_ENTRY.Calendar"/>
    <EntitySet Name="TimeEntryCollection" EntityType="ZZ_TIME_ENTRY.TimeEntry"/>
    <EntitySet Name="ProjectReleaseCheckSet" EntityType="ZZ_TIME_ENTRY.Check"/></EntityContainer>
</Schema></edmx:DataServices></edmx:Edmx>`;
const employeeMetadata = ns => `<edmx:Edmx><edmx:DataServices><Schema Namespace="${ns}">
  <EntityType Name="Employment"><Property Name="EmployeeId"/><Property Name="IsDefaultAssignment"/></EntityType>
  <EntityContainer Name="C"><EntitySet Name="ConcurrentEmploymentSet" EntityType="${ns}.Employment"/></EntityContainer>
</Schema></edmx:DataServices></edmx:Edmx>`;
const hourTypes = { 7101: { type: '7101', typeReadable: 'typeBilled' }, 7102: { type: '7102', typeReadable: 'typeUnbilled' },
  7103: { type: '7103', typeReadable: 'typeTravel' }, 7104: { type: '7104', typeReadable: 'typeParttime' } };
const mapping = (semanticAction, url, text) => ({ semanticObject: 'Zeitbuchung', semanticAction, applicationType: 'SAPUI5', text,
  applicationDependencies: JSON.stringify({ name: 'zz.time', url, manifest: url + '/manifest.json',
    asyncHints: { libs: [{ name: 'sap.m' }, { name: 'zz.lib' }] } }) });
const manifest = { 'sap.app': { dataSources: { main: { type: 'OData', uri: TIME }, hours: { type: 'JSON', uri: 'model/hourTypes.json' } } } };

function session({ loggedIn = true, noAccess = false, twoApps = false, twoEmployees = false } = {}) {
  const requests = [];
  const files = {
    '/sap/bc/ui2/start_up?so=*&action=*&systemAliasesFormat=object&shellType=FLP&depth=0': { targetMappings: {
      a: mapping('erfassen', APP, 'Zeiten erfassen'),
      ...twoApps && { b: mapping('pflegen', SECOND, 'Zeiten pflegen') },
      c: { semanticObject: 'Shell', semanticAction: 'home', applicationType: 'URL', url: '/' } } },
    [APP + '/manifest.json']: manifest,
    [SECOND + '/manifest.json']: manifest,
    [APP + '/model/hourTypes.json']: hourTypes,
    [SECOND + '/model/hourTypes.json']: hourTypes,
    [APP + '/Component-preload.js']: 'x={type:"7104",typeReadable:t._i18n("typeParttime")};if(e.Lstar==="TEILZ")y()',
    '/sap/bc/ui2/app_index/ui5_app_info_json?id=zz.lib': { 'zz.lib': { manifest: '/sap/bc/ui5_ui5/sap/zz_lib/manifest.json' } },
    '/sap/bc/ui5_ui5/sap/zz_lib/manifest.json': { 'sap.app': { dataSources: {
      emp: { type: 'OData', uri: EMPLOYEE.slice(0, -1) }, ...twoEmployees && { staff: { type: 'OData', uri: OTHER_EMPLOYEE } } } } },
    [TIME + '$metadata']: noAccess ? 403 : timeMetadata,
    [EMPLOYEE + '$metadata']: employeeMetadata('ZZ_EMPLOYEE'),
    [OTHER_EMPLOYEE + '$metadata']: employeeMetadata('ZZ_STAFF'),
  };
  return {
    requests,
    async get(path) {
      requests.push(path);
      if (!loggedIn) return { status: 302, text: '' };
      const body = files[path];
      if (body === undefined) return { status: 404, text: '' };
      if (typeof body === 'number') return { status: body, text: '' };
      return { status: 200, text: typeof body === 'string' ? body : JSON.stringify(body) };
    },
  };
}

const expected = { timesheetService: TIME, employeeService: EMPLOYEE, entityType: 'ZZ_TIME_ENTRY.TimeEntry',
  appHash: 'Zeitbuchung-erfassen', partTimeRole: 'TEILZ',
  kinds: { 7101: 'fakturiert', 7102: 'nicht fakturiert', 7103: 'Reise', 7104: 'Teilzeit' } };

module.exports = { session, expected, TIME, EMPLOYEE, OTHER_EMPLOYEE };
