// ==UserScript==
// @name           [WoD] Ausrüster Plus
// @version        0.10.7
// @author         demawi
// @namespace      demawi
// @description    Erweiterungen für die Ausrüstung.
//
// @match          *://*.world-of-dungeons.de/wod/spiel/hero/items.php*
// @match          *://*.world-of-dungeons.de/wod/spiel/settings/heroes.php*
// @match          *://world-of-dungeons.de/*
// @require        repo/DemawiRepository.js
//
// @require        https://code.jquery.com/jquery-3.7.1.min.js#sha512=v2CJ7UaYy4JwqLDIrZUI/4hqeoQieOmAZNXBeQyjo21dadnwR+8ZaIJVT8EE2iyI61OV8e6M8PP2/4hpQINQ/g==
// @require        https://code.jquery.com/ui/1.14.1/jquery-ui.js#sha512=ETeDoII5o/Zv6W1AtLiNDwfdkH684h6M/S8wd2N0vMEAeL3UAOf7a1SHdP1LGDieDrofe1KZpp9k6yLkR90E6A==
// @require	       https://cdnjs.cloudflare.com/ajax/libs/select2/4.0.13/js/select2.min.js#sha512=2ImtlRlf2VVmiGZsjm9bEyhjGW4dU7B6TNwh/hx/iSByxNENtj3WVE6o/9Lj4TJeVXPi4bnOIMXFIJJAeufa0A==
// @icon           https://world-of-dungeons.de/wod/css/WOD.gif
// ==/UserScript==
// *************************************************************
// *** WoD-Kampfkonfig Plus                                  ***
// *** Dieses Script ist Freeware                            ***
// *** Wer es verbessern will, moege dies tun, aber bitte    ***
// *** nicht meinen Namen entfernen.                         ***
// *** Danke! demawi                                         ***
// *************************************************************

(function () {
    'use strict';

    const _ = demawiRepository;
    const DEBUG = false;

    class Mod {
        static modname = "AusrüsterPlus";
        static dbname = "wodDB";

        static async startMod() {
            const indexedDb = await _.WoDStorages.tryConnectToMainDomain(Mod.dbname);
            if (!indexedDb) return;
            await MyStorage.initMyStorage(indexedDb);
            demawiRepository.startMod();
            Mod.onEveryPage();

            switch (_.WoD.getView()) {
                case _.WoD.VIEW.ITEMS_GEAR:
                    await Ausruester.start();
                    break;
                case _.WoD.VIEW.MY_HEROES:
                    await MeineHeldenView.start();
                    break;
            }
        }

        static onEveryPage() {
            _.MyMod.onEveryPage("equipper", async function () {
                const heroId = _.WoD.getMyHeroId(doc);
                const myWorld = _.WoD.getMyWorld(doc);
                const nextDungeonSpan = doc.querySelector("#gadgetNextdungeonTime");
                if (nextDungeonSpan) {
                    const myEquipCfg = await _.WoDStorages.getCreateObjectStore("equipHero").getValue(myWorld + heroId);
                    const currentCfg = myEquipCfg.current;
                    if (currentCfg) {
                        const combatConfigElem = nextDungeonSpan.parentElement.querySelector("div[id^='CombatDungeonConfigSelector']");
                        // const dungeonId = combatConfigElem.id.split("|")[1];
                        const child = combatConfigElem.querySelector(":scope > :has(a)") || combatConfigElem.querySelector("a");
                        combatConfigElem.insertBefore(doc.createTextNode("Verhalten: "), child);
                        const myElem = doc.createElement("div");
                        nextDungeonSpan.parentElement.append(myElem);
                        myElem.append(doc.createTextNode("Ausrüstung: "));
                        const aHref = doc.createElement("a");
                        const url = new URL("/wod/spiel/hero/items.php", doc.baseURI);
                        url.searchParams.append("view", "gear");
                        url.searchParams.append("session_hero_id", heroId);
                        aHref.innerHTML = currentCfg;
                        aHref.href = url;
                        myElem.append(aHref);
                    }
                }

            });
        }

    }

    class Ausruester {

        static async start() {
            await MySettings.getFresh();
            _.WoDUI.addTitleButtonBar([
                {
                    button: _.UI.createButton(" ↩", async () => {
                        setTimeout(() => {
                            SettingsView.updateSlotActiveColor();
                        }, 10)
                    }),
                    content: undefined,
                },
                {
                    button: _.UI.createButton(" ⚙"),
                    content: async () => {
                        return await SettingsView.getSettingsView();
                    },
                }
            ]);
            await GemHandler.init();
            await EquipConfig.init();
            await ControlBar.init();
            await SelectOptimizer.init();
            await EquipConfig.isUptodate();
            await SettingsView.init();
        }

    }

    class SettingsView {
        static async getSettingsView() {
            const settings = await MySettings.get();

            const settingTable = document.createElement("div");

            let tableContent = [];
            tableContent.push(["Buttons immer sichtbar: ", _.UI.createCheckBox(() => settings.get(MySettings.SETTING.BUTTONS_ALWAYS_VISIBLE),
                async function (value) {
                    settings.set(MySettings.SETTING.BUTTONS_ALWAYS_VISIBLE, value);
                    await settings.save();
                }), "(Ausrüstungs-Seite muss danach nochmal geladen werden)"]);
            settingTable.append(_.UI.createTable(tableContent));
            tableContent = [];

            _.SettingsPage.addHeader(settingTable, "Pro Held", "Die Konfiguration wird für jeden Helden separat gespeichert.");
            const equipCfg = await EquipConfig.get();

            const elements = document.createElement("div");

            const updateElements = function () {
                elements.style.display = equipCfg.deactivatedSlots ? "" : "none";
            }
            tableContent.push(["Einzelslot Konfiguration: ", _.UI.createCheckBox(() => !!equipCfg.deactivatedSlots,
                async function (value) {
                    if (value) equipCfg.deactivatedSlots = {};
                    else delete equipCfg.deactivatedSlots;
                    await MyStorage.equipHero.setValue(equipCfg);
                    updateElements();
                })]);
            updateElements();
            let lastSlotName;
            const _this = this;
            for (const slotName of FormHelper.getAllPotentialSlotNames()) {
                if (lastSlotName === slotName) continue;
                lastSlotName = slotName;
                const slotElem = document.createElement("span");
                slotElem.style.cursor = "pointer";
                if (elements.children.length > 0) elements.append(document.createElement("br"));
                elements.append(slotElem);
                let slotIsDeactivated = this.isSlotDeactive(equipCfg, slotName);
                let updateColor = async function () {
                    if (slotIsDeactivated) {
                        slotElem.innerHTML = "<img src='" + _.UI.WOD_SIGNS.NO + "' /> " + FormHelper.getRealSlotName(slotName);
                        slotElem.title = "Slot ist NICHT aktiv";
                    } else {
                        slotElem.innerHTML = "<img src='" + _.UI.WOD_SIGNS.YES + "' /> " + FormHelper.getRealSlotName(slotName);
                        slotElem.title = "Slot ist aktiv";
                    }
                }
                slotElem.onclick = async function () {
                    const deactivatedSlots = equipCfg.deactivatedSlots || (equipCfg.deactivatedSlots = {});
                    slotIsDeactivated = !slotIsDeactivated;
                    deactivatedSlots[slotName] = slotIsDeactivated;
                    await MyStorage.equipHero.setValue(equipCfg);
                    await updateColor();
                }
                await updateColor();
            }
            tableContent.push(["", elements]);

            settingTable.append(_.UI.createTable(tableContent));
            return settingTable;
        }

        static async init() {
            if (EquipConfig.withSlotDeactivation()) {
                await this.updateSlotActiveColor();
            }
        }

        static isSlotDeactive(equipCfg, slotName) {
            return equipCfg.deactivatedSlots && (equipCfg.deactivatedSlots[slotName] || false);
        }

        static async updateSlotActiveColor() {
            const equipCfg = await EquipConfig.get();

            const deactivatedSlots = equipCfg.deactivatedSlots;
            const theForm = FormHelper.getTheForm();
            const allSlots = FormHelper.getAllExistingSlots();
            let lastSlotName;
            for (const [slotName, slotIdx] of allSlots) {
                //if (lastSlotName === slotName) continue;
                lastSlotName = slotName;
                let slotIsDeactivated = this.isSlotDeactive(equipCfg, slotName);
                const selectInput = theForm["LocationEquip[go_" + slotName + "][" + slotIdx + "]"];

                let slotHandler;
                const firstTD = selectInput.parentElement.parentElement.children[0];
                slotHandler = firstTD;

                let updateColor = function () {
                    if (slotIsDeactivated) {
                        slotHandler.style.color = "#777777";
                    } else {
                        slotHandler.style.color = "white";
                    }
                }
                updateColor();
            }
        }
    }

    class MeineHeldenView {


        static async start() {
            const contentTable = document.querySelector(".content_table");
            if (!contentTable) return;
            const alleHeldenInfo = _.MyHeroesView.getFullInformation();
            let first = true;
            for (const curTr of contentTable.querySelectorAll("tr")) {
                if (first) {
                    first = false;
                    const th = document.createElement("th");
                    th.colSpan = 2;
                    th.innerHTML = "Ausrüstung";
                    curTr.append(th);
                } else {
                    const heroId = new URL(curTr.querySelector("a").href).searchParams.get("id");
                    const myWorld = _.WoD.getMyWorld();
                    const equipConfigs = await EquipConfig.loadIt(heroId, myWorld);
                    const tdName = document.createElement("td");
                    curTr.append(tdName);
                    if (equipConfigs && equipConfigs.current) {
                        const aHref = document.createElement("a");
                        const url = new URL("/wod/spiel/hero/items.php", document.baseURI);
                        url.searchParams.append("view", "gear");
                        url.searchParams.append("session_hero_id", heroId);
                        aHref.innerHTML = equipConfigs.current;
                        aHref.href = url;
                        tdName.append(aHref);
                    }
                    const timeCheck = document.createElement("td");
                    curTr.append(timeCheck);
                    if (!equipConfigs) continue;
                    const myEquipTs = equipConfigs.ts;
                    let tooltip = "";
                    if (myEquipTs) {
                        const hoursExpired = Math.round((new Date().getTime() - myEquipTs) / 360000) / 10;
                        tooltip = "Letzter Check: <b>" + hoursExpired + "h</b> " + " (" + _.util.formatDateAndTime(myEquipTs) + ")";

                        const checkMode = equipConfigs.dirtyMode || EquipConfig.CHECK_MODE.EVERY_RUN;
                        if (checkMode.startsWith(EquipConfig.CHECK_MODE.HOURS)) {
                            const hours = checkMode.split(":")[1];
                            //tooltip += "<br><br>CheckMode: " + hours + " Stunden (Nach " + hours + " Stunden soll die Ausrüstung geprüft werden)";
                        } else {
                            switch (checkMode) {
                                case EquipConfig.CHECK_MODE.EVERY_RUN:
                                    //tooltip += "<br><br>CheckMode: Dungeon-Run (Nach jedem Dungeon-Run soll die Ausrüstung geprüft werden)";
                                    break;
                                case EquipConfig.CHECK_MODE.NONE:
                                    //tooltip += "<br><br>CheckMode: ist aus";
                                    break;
                            }
                        }
                        timeCheck.style.cursor = "pointer";
                        const heldenInfo = alleHeldenInfo[heroId];
                        const equipIsExpired = await EquipConfig.isDirty(equipConfigs, heldenInfo.nextDungeonTime)
                        if (equipIsExpired !== undefined) {
                            timeCheck.innerHTML += equipIsExpired === 0 ? " ?" : (equipIsExpired > 0 ? "⚠️ <sup>" + hoursExpired + "h</sup>" : "");
                        }
                    }
                    if (equipConfigs.curErrors) {
                        if (tooltip.length > 0) tooltip += "<br><br>";
                        tooltip += _.UI.SIGNS.ERROR + "<br>" + Object.values(equipConfigs.curErrors).join("<br>");
                        timeCheck.innerHTML = _.UI.SIGNS.ERROR + timeCheck.innerHTML;
                    }
                    if (timeCheck.innerHTML === "") timeCheck.innerHTML = "✓";
                    if (tooltip !== "") _.WoD.addTooltip(timeCheck, tooltip);
                }
            }
        }
    }

    class ControlBar {

        static hasChange_Loadout_Server;
        static hasChange_UI_Loadout;
        static hasChange_UI_Loadout_Equip;
        static hasChange_UI_Loadout_VGConfig;
        static hasChange_UI_Server;
        static hasChange_UI_Server_Equip;
        static hasChange_UI_CurrentLoadout_Equip;
        static hasChange_UI_CurrentLoadout_VGConfig;

        static loadoutNamePanel;
        static markerPanel_UI_Loadout;
        static markerPanel_Loadout_Server;
        static markerPanel_UI_Server;

        static ui2XXXPanel;

        static warningPanel;
        static loadOutSelect;
        static applyLoadout2ServerButton;
        static applyUi2ServerButton;
        static applyUi2Loadout;
        static renameButton;
        static newButton;
        static vgSyncButton;
        static applyUi2Loadout2Server;
        static deleteButton;

        static marker_Right = "⮞"; // ↷Commit changes to server
        static marker_Left = "⮝"; // ⮜Commit changes to indexedDb
        static marker_Rollback = "🔙"; //
        static marker_Warn = "⚠️";
        static marker_brokenLink = "⛓️‍💥";
        static marker_link = "🔗";

        static updateProfileName() {
            const currentLoadoutName = EquipConfig.getCurrentLoadoutName();
            if (currentLoadoutName) {
                this.loadoutNamePanel.innerHTML = "Aktuell geladen: " + currentLoadoutName;
                this.nameIt.innerHTML = currentLoadoutName;
            } else {
                this.loadoutNamePanel.innerHTML = "";
                this.nameIt.innerHTML = "UI";
            }

            this.markerPanel_UI_Loadout.innerHTML = this.hasChange_UI_Loadout ? "*" : "✓";
            this.markerPanel_Loadout_Server.innerHTML = this.hasChange_Loadout_Server ? "*" : "✓";
            this.markerPanel_UI_Server.innerHTML = this.hasChange_UI_Server ? "*" : "✓";
            this.markerPanel_UI_Loadout.title = this.hasChange_UI_Loadout ? "UI<>Loadout. Das Loadout wurde noch nicht für später gespeichert!" : "UI=Loadout. Das gewählte Loadout stimmt mit der aktuellen Auswahl der UI überein!";
            this.markerPanel_Loadout_Server.title = this.hasChange_Loadout_Server ? "Loadout<>Server. Das Loadout ist aktuell noch nicht ausgerüstet!" : "Loadout=Server. Das gewählte Loadout stimmt mit dem Server überein!";
            this.markerPanel_UI_Server.title = this.hasChange_UI_Server ? "UI<>Server. UI und Server unterscheiden sich" : "UI=Server. Die gewählte Ausrüstung entspricht dem Stand des Servers";
        }

        static async init() {
            const _this = this;

            const panel = document.createElement("div");
            panel.style.textAlign = "right";
            this.loadoutNamePanel = document.createElement("div");
            this.loadoutNamePanel.title = "Das aktuelle Loadout, welches beim Neuladen der Seite verwendet wird";
            this.loadoutNamePanel.style.marginBottom = "2px";
            this.loadOutSelect = document.createElement("select");
            this.loadOutSelect.style.minWidth = "100px";

            this.warningPanel = document.createElement("div");
            this.warningPanel.style.color = "#FF5555";

            this.markerPanel_Loadout_Server = document.createElement("span");
            this.markerPanel_Loadout_Server.style.width = "10px";
            this.markerPanel_Loadout_Server.style.cursor = "help";
            this.markerPanel_Loadout_Server.style.textAlign = "center";
            this.markerPanel_Loadout_Server.style.display = "inline-block";
            this.markerPanel_Loadout_Server.style.marginLeft = "3px";
            //this.markerPanel_Loadout_Server.style.marginRight = "3px";

            this.markerPanel_UI_Loadout = document.createElement("span");
            //this.markerPanel_UI_Loadout.style.width = "10px";
            this.markerPanel_UI_Loadout.style.cursor = "help";
            this.markerPanel_UI_Loadout.style.textAlign = "center";
            this.markerPanel_UI_Loadout.style.display = "inline-block";
            //this.markerPanel_UI_Loadout.style.marginLeft = "3px";
            this.markerPanel_UI_Loadout.style.marginRight = "3px";

            this.markerPanel_UI_Server = document.createElement("span");
            this.markerPanel_UI_Server.style.width = "10px";
            this.markerPanel_UI_Server.style.cursor = "help";
            this.markerPanel_UI_Server.style.textAlign = "center";
            this.markerPanel_UI_Server.style.display = "inline-block";
            this.markerPanel_UI_Server.style.marginLeft = "3px";
            //this.markerPanel_UI_Server.style.marginRight = "3px";


            this.loadOutSelect.onchange = function () {
                _this.clearErrors();
                _this.onDataChange();
            }

            const updateSelect = function (profilName, initial) {
                //console.log("updateSelect", profilName);
                _this.updateProfileName();
                _this.loadOutSelect.innerHTML = "";
                const anzahlTageFuerLastUsed = 8;
                let lastUsedTime = new Date();
                lastUsedTime.setDate(lastUsedTime.getDate() - anzahlTageFuerLastUsed);
                lastUsedTime = lastUsedTime.getTime();
                const text = "In den letzten " + anzahlTageFuerLastUsed + " Tagen aktiv";
                const lastUsedProfiles = [];
                const nonLastUsedProfiles = [];

                for (const [curProfileName, data] of Object.entries(EquipConfig.getLoadouts())) {
                    if (data.ts >= lastUsedTime) lastUsedProfiles.push(curProfileName);
                    else nonLastUsedProfiles.push(curProfileName);
                }

                const addEntry = function (curProfileName) {
                    const selected = profilName === curProfileName ? "selected" : "";
                    _this.loadOutSelect.innerHTML += "<option " + selected + ">" + curProfileName + "</option>";
                }

                if (nonLastUsedProfiles.length > 0) {
                    _this.loadOutSelect.innerHTML += "<option disabled>⎯⎯⎯⎯⎯⎯⎯⎯⎯ In den letzten " + anzahlTageFuerLastUsed + " Tagen genutzt ⎯⎯⎯⎯⎯⎯⎯⎯⎯</option>";
                }
                for (const cur of lastUsedProfiles.sort(_.util.localeComparator)) {
                    addEntry(cur);
                }
                if (nonLastUsedProfiles.length > 0) {
                    _this.loadOutSelect.innerHTML += "<option disabled>⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯</option>";
                    for (const cur of nonLastUsedProfiles.sort(_.util.localeComparator)) {
                        addEntry(cur);
                    }
                }

                _.Libs.betterSelect2(_this.loadOutSelect);

                if (!initial) _this.onDataChange();
            }

            const askForLoadoutName = async function (initialLoadoutname) {
                let loadoutName = initialLoadoutname || "";
                let errMsg = "";
                do {
                    loadoutName = window.prompt((errMsg ? errMsg + " " : "") + "Loadoutname:", loadoutName);
                    errMsg = "";
                    if (loadoutName) {
                        if (loadoutName === initialLoadoutname) {
                            // ok
                        } else if (await EquipConfig.hasLoadout(loadoutName)) {
                            errMsg = "Das Loadout existiert bereits!";
                        }
                    }
                } while (errMsg);
                return loadoutName;
            }

            const saveCurrentUI2Loadout = async function (askForName) {
                let profileName;
                if (!askForName) {
                    if (_this.getCurrentSelectedLoadoutName() !== EquipConfig.getCurrentLoadoutName()) {
                        const confirm = window.confirm("Wollen sie das Loadout wirklich überschreiben?");
                        if (!confirm) return;
                    }
                    profileName = _this.getCurrentSelectedLoadoutName();
                } else {
                    profileName = await askForLoadoutName(_this.hasSelectedLoadout() && _this.getCurrentSelectedLoadoutName());
                }
                if (!profileName) return;

                const equipConfig = EquipConfig.getLoadoutFromUI();
                await EquipConfig.saveCurrentToLoadout(profileName, equipConfig);
                console.log("Equip wurde gespeichert: ", equipConfig);
                return profileName;
            }

            const loadCurrent = async function () {
                const profileName = _this.loadOutSelect.value;
                const loadout = await EquipConfig.getLoadout(profileName);
                await EquipConfig.setCurrent(profileName, true);
                Loadouter.applyLoadout(loadout);
            }

            const renameCurrent = async function () {
                const previousLoadoutName = _this.getCurrentSelectedLoadoutName();
                const loadoutName = await askForLoadoutName(previousLoadoutName);
                if (loadoutName) {
                    await EquipConfig.renameLoadout(previousLoadoutName, loadoutName);
                    _this.updateProfileName();
                    updateSelect(loadoutName);
                }
            }

            const createButton = function (content, onclick) {
                const result = document.createElement("button");
                result.type = "button";
                result.style.display = "none";
                result.innerHTML = content;
                result.style.lineHeight = "1em";
                result.style.paddingTop = "2px";
                result.style.paddingBottom = "2px";
                result.style.paddingLeft = "5px";
                result.style.paddingRight = "5px";
                result.style.verticalAlign = "middle";
                result.onclick = onclick;
                return result;
            }
            const willSubmitToServer = function (button, revert) {
                button.innerHTML = button.innerHTML.replace(_this.marker_Right, _.UI.createSpinner().outerHTML);
            }

            this.applyUi2Loadout = createButton(this.marker_Left + " Speichern", async function (e) {
                const saved = await saveCurrentUI2Loadout(false);
                if (saved) {
                    updateSelect(_this.getCurrentSelectedLoadoutName());
                    await _this.revalidateAll();
                }
                await EquipConfig.isUptodate();
            });


            const saveAndRename = async function () {
                const previousLoadoutName = _this.getCurrentSelectedLoadoutName();
                const savedLoadoutName = await saveCurrentUI2Loadout(true);
                if (savedLoadoutName) {
                    if (previousLoadoutName !== savedLoadoutName) {
                        await EquipConfig.deleteLoadout(previousLoadoutName);
                    }
                    updateSelect(savedLoadoutName || previousLoadoutName);
                }
            }

            this.revertUiButton = createButton("🔙 " + this.marker_Right, async function () {
                willSubmitToServer(this);
                window.location.reload();
            });

            this.newButton = createButton(" ➕", async function () {
                const savedLoadoutName = await saveCurrentUI2Loadout(true);
                if (savedLoadoutName) {
                    updateSelect(savedLoadoutName);
                    await _this.revalidateAll();
                }
                await EquipConfig.isUptodate();
            });
            this.newButton.style.width = "22px"
            this.newButton.style.paddingLeft = "0px"
            this.newButton.style.paddingRight = "0px"

            this.applyUi2Loadout2Server = createButton(this.marker_Left + " Speichern + Ausrüsten " + this.marker_Right, async function () {
                await saveCurrentUI2Loadout();
                willSubmitToServer(this);
                await loadCurrent();
            });

            this.renameButton = createButton("✎", async function () {
                await renameCurrent();
            });
            this.renameButton.style.width = "22px"
            this.renameButton.style.paddingLeft = "0px"
            this.renameButton.style.paddingRight = "0px"

            this.applyLoadout2ServerButton = createButton("Ausrüsten " + this.marker_Right, async function () {
                willSubmitToServer(this);
                await loadCurrent();
            });

            this.applyUi2ServerButton = createButton("Anwenden " + this.marker_Right, async function () {
                willSubmitToServer(this);
                document.querySelector("input[name='ok']").click();
            });

            this.activButton = createButton("Aktuell", async function () {
                EquipConfig.setCurrent(_this.getCurrentSelectedLoadoutName(), true);
                _this.onDataChange();
            });

            this.vgSyncButton = createButton("NachfüllenTest " + this.marker_Right, async function () {
                //_this.vgSyncButton.innerHTML = _this.vgSyncButton.innerHTML.replace(_this.marker_Right, _.UI.createSpinner().outerHTML);
                VGKonfig.getDynamicVGs((await EquipConfig.getSelectedLoadout()).vgs, {}, true);
            });

            this.deleteButton = createButton("❌", async function () {
                const loadoutName = _this.loadOutSelect.value;
                const confirm = window.confirm("Soll das Loadout '" + loadoutName + "' wirklisch gelöscht werden?");
                if (confirm) {
                    await EquipConfig.deleteLoadout(loadoutName);
                    updateSelect(EquipConfig.getCurrentLoadoutName());
                }
            });
            this.deleteButton.style.width = "22px"
            this.deleteButton.style.paddingLeft = "0px"
            this.deleteButton.style.paddingRight = "0px"

            // 1st row
            //panel.append(this.loadoutNamePanel);

            // 2nd row: Loadout -> Server
            let subpanel = this.ui2XXXPanel = document.createElement("div");
            panel.append(subpanel);

            const selectPanel = document.createElement("span");
            subpanel.append(selectPanel);
            selectPanel.style.zIndex = 1;
            const buttonPanel = document.createElement("span");
            selectPanel.style.position = "relative";
            selectPanel.append(buttonPanel);

            if (MySettings.isButtonsImmerSichtbar()) {
                _this.newButton.style.display = "";
                _this.renameButton.style.display = "";
                _this.deleteButton.style.display = "";
            } else {
                buttonPanel.style.display = "inline-block";
                buttonPanel.style.position = "absolute";
                buttonPanel.style.width = "100%";
                buttonPanel.style.textAlign = "left";
                selectPanel.onmouseenter = function () {
                    buttonPanel.style.top = (selectPanel.offsetHeight + 2) + "px";
                    _this.newButton.style.display = "";
                    _this.renameButton.style.display = _this.hasSelectedLoadout() ? "" : "none";
                    _this.deleteButton.style.display = _this.hasSelectedLoadout() ? "" : "none";
                }
                const leaveFn = function () {
                    _this.newButton.style.display = "none";
                    _this.renameButton.style.display = "none";
                    _this.deleteButton.style.display = "none";
                };
                this.loadOutSelect.onclick = leaveFn;
                selectPanel.onmouseleave = leaveFn;
                leaveFn();
            }


            buttonPanel.append(this.newButton);
            buttonPanel.append(this.renameButton);
            buttonPanel.append(this.deleteButton);
            selectPanel.append(this.loadOutSelect);
            selectPanel.style.textAlign = "left";


            subpanel.append(this.activButton);
            subpanel.append(this.applyLoadout2ServerButton);
            subpanel.append(this.markerPanel_Loadout_Server);

            // 3rd row: UI -> Loadout / Server
            subpanel = this.ui2XXXPanel = document.createElement("div");
            subpanel.style.marginTop = "2px";
            subpanel.style.marginBottom = "2px";
            subpanel.style.display = "none";
            panel.append(subpanel);
            this.nameIt = _.UI.createElem("span", "UI: ");
            subpanel.append(this.nameIt);
            subpanel.append(this.markerPanel_UI_Loadout);
            subpanel.append(this.revertUiButton);
            subpanel.append(this.applyUi2Loadout);
            subpanel.append(this.applyUi2Loadout2Server);
            subpanel.append(this.applyUi2ServerButton);
            subpanel.append(this.vgSyncButton);
            subpanel.append(this.markerPanel_UI_Server);

            // 4th row: Persistent Loadout actions
            subpanel = document.createElement("div");
            subpanel.style.marginTop = "2px";
            subpanel.style.marginBottom = "2px";
            panel.append(subpanel);
            //panel.style.marginLeft = "0px";
            panel.style.marginTop = "10px";
            panel.style.float = "right";
            panel.append(this.warningPanel);

            updateSelect(EquipConfig.getCurrentLoadoutName(), true);

            const title = document.querySelector("h1");
            title.style.display = "inline-block";
            title.parentElement.insertBefore(panel, title.nextSibling);

            this.applyUi2ServerButton.title = "";
            this.newButton.title = "Angezeigte Ausrüstung als Loadout unter einem abgefragten Namen speichern.";
            this.applyUi2Loadout2Server.title = ""; // wird dynamisch bestimmt
            this.applyLoadout2ServerButton.title = ""; // wird dynamisch bestimmt
            this.applyUi2Loadout.title = ""; // wird dynamisch bestimmt
            this.vgSyncButton.title = "Anhand der hinterlegten VG-Konfig im Loadout die Tasche befüllen.";
            this.revertUiButton.title = "Jegliche gemachte Änderungen verwerfen und die Seite neu laden.";

            // Einzig auf Loadout bezogen
            this.activButton.title = "Als aktuelles Loadout übernehmen.";
            this.renameButton.title = "Das gewählte Loadout umbenennen.";
            this.deleteButton.title = "Das gewählte Loadout löschen";
        }

        static notPreferredOpacity = 0.65;

        /**
         * Wird aufgerufen, wenn ein Gegenstand, die Loadout-Auswahl oder eine VG-Konfig geändert wird.
         */
        static async onDataChange() {
            const selectedLoadoutName = this.getCurrentSelectedLoadoutName();
            const hasVGsConfigured = this.hasSelectedLoadout() && (await EquipConfig.getSelectedLoadout()).vgs;

            [this.hasChange_UI_Loadout_Equip, this.hasChange_UI_Loadout_VGConfig] = (!this.hasSelectedLoadout() && [false, false]) || await EquipConfig.differs_UI_Loadout(selectedLoadoutName);
            [this.hasChange_UI_CurrentLoadout_Equip, this.hasChange_UI_CurrentLoadout_VGConfig] = (!EquipConfig.getCurrentLoadoutName() && [false, false]) || await EquipConfig.differs_UI_Loadout(EquipConfig.getCurrentLoadoutName());
            this.hasChange_UI_Loadout = this.hasChange_UI_Loadout_Equip || this.hasChange_UI_Loadout_VGConfig;
            this.hasChange_Loadout_Server = !this.hasSelectedLoadout() || await EquipConfig.differs_Loadout_Server(selectedLoadoutName);
            this.hasChange_UI_Server = await EquipConfig.differs_UI_Server();
            this.hasChange_UI_Server_Equip = await EquipConfig.differs_UI_Server_OhneVGs();
            if (DEBUG) console.log("DIFF", selectedLoadoutName, "UI<>Loadout:" + this.hasChange_UI_Loadout, "Loadout<>Server:" + this.hasChange_Loadout_Server, "UI<>Server:" + this.hasChange_UI_Server);

            // 3nd Row
            this.ui2XXXPanel.style.display = this.hasSelectedLoadout() && this.hasChange_UI_Loadout || this.hasChange_UI_Server ? "" : "none";
            this.applyUi2Loadout.style.display = this.hasSelectedLoadout() && this.hasChange_UI_Loadout ? "" : "none";
            this.applyUi2Loadout2Server.style.display = this.hasSelectedLoadout() && this.hasChange_UI_Loadout ? "" : "none"; // && this.hasChange_UI_Server
            this.applyUi2ServerButton.style.display = this.hasChange_UI_Server ? "" : "none";
            this.revertUiButton.style.opacity = this.notPreferredOpacity;

            //this.renameButton.style.display = this.hasSelectedLoadout() ? "" : "none";
            this.applyLoadout2ServerButton.style.display = this.hasSelectedLoadout() ? "" : "none"; //  && (this.hasChange_Loadout_Server || hasVGsConfigured)
            this.vgSyncButton.style.display = "none"; // & hasVGsConfigured && !this.hasChange_UI_Loadout ? "" : "none";
            //this.newButton.style.display = ""; // ist immer möglich
            this.revertUiButton.style.display = this.hasChange_UI_Server || (!this.hasChangedProfile() && this.hasChange_UI_Loadout_VGConfig) ? "" : "none";

            const unverifiedPrefix = ""; // this.hasChange_UI_Server_Equip ? " Unverifiziert" : "";
            const unverifiedMessage = this.hasChange_UI_Server_Equip ? "\n" + this.marker_Warn + " Die Ausrüstung wurde noch nicht an den Server übertragen. Somit ist nicht sichergestellt, dass diese Ausrüstung valide ist" : "";

            // Speichern
            if (this.getCurrentSelectedLoadoutName() !== EquipConfig.getCurrentLoadoutName()) {
                this.applyUi2Loadout.innerHTML = this.marker_Left + unverifiedPrefix + " Überschreiben";
                this.applyUi2Loadout.style.opacity = this.notPreferredOpacity;
                this.applyUi2Loadout.title = "Angezeigte Ausrüstung im Loadout speichern." + unverifiedMessage;
            } else {
                this.applyUi2Loadout.innerHTML = this.marker_Left + unverifiedPrefix + " Speichern";
                this.applyUi2Loadout.style.opacity = unverifiedPrefix ? this.notPreferredOpacity : "";
                this.applyUi2Loadout.title = "Angezeigte Ausrüstung im Loadout speichern." + unverifiedMessage;
            }
            // Speichern (UI->Loadout) + Anwenden (Loadout->Server)
            if (this.getCurrentSelectedLoadoutName() !== EquipConfig.getCurrentLoadoutName()) {
                this.applyUi2Loadout2Server.innerHTML = this.marker_Left + unverifiedPrefix + " Überschreiben + Ausrüsten " + this.marker_Right;
                this.applyUi2Loadout2Server.style.opacity = this.notPreferredOpacity;
                this.applyUi2Loadout2Server.title = "Angezeigte Ausrüstung im Loadout speichern und auch direkt ausrüsten. VGs werden entsprechend der hinterlegten Konfiguration automatisch befüllt!" + unverifiedMessage;
            } else if (!this.hasChange_UI_Server && !this.hasChange_UI_Loadout_VGConfig) {
                this.applyUi2Loadout2Server.innerHTML = this.marker_Left + unverifiedPrefix + " Speichern + Ausrüsten " + this.marker_Right;
                this.applyUi2Loadout2Server.style.opacity = this.notPreferredOpacity;
                this.applyUi2Loadout2Server.style.display = "none";
                this.applyUi2Loadout2Server.title = "Angezeigte Ausrüstung im Loadout speichern und auch direkt ausrüsten. VGs werden entsprechend der hinterlegten Konfiguration automatisch befüllt!" + unverifiedMessage;
            } else {
                this.applyUi2Loadout2Server.innerHTML = this.marker_Left + unverifiedPrefix + " Speichern + Ausrüsten " + this.marker_Right;
                this.applyUi2Loadout2Server.style.opacity = unverifiedPrefix ? this.notPreferredOpacity : "";
                this.applyUi2Loadout2Server.title = "Angezeigte Ausrüstung im Loadout speichern und auch direkt ausrüsten. VGs werden entsprechend der hinterlegten Konfiguration automatisch befüllt!" + unverifiedMessage;
            }
            // Anwenden (Loadout->Server)
            if (this.hasChange_UI_Loadout && this.hasChange_UI_Server) {
                this.applyLoadout2ServerButton.innerHTML = this.marker_Rollback + " " + this.marker_Right;
                this.applyLoadout2ServerButton.style.opacity = this.notPreferredOpacity;
                this.applyLoadout2ServerButton.title = "Gewähltes Loadout laden und VGs neu befüllen!!\n" + this.marker_Rollback + ": Änderungen an der UI werden verworfen";
            } else {
                this.applyLoadout2ServerButton.innerHTML = "" + this.marker_Right;
                this.applyLoadout2ServerButton.style.opacity = "";
                this.applyLoadout2ServerButton.title = "Gewähltes Loadout laden! VGs werden entsprechend der hinterlegten Konfiguration automatisch befüllt!";
            }
            // Anwenden (UI->Server)
            if (this.hasChange_UI_CurrentLoadout_VGConfig) {
                this.applyUi2ServerButton.innerHTML = this.marker_Rollback + " Anwenden " + this.marker_Right;
                this.applyUi2ServerButton.style.opacity = this.notPreferredOpacity;
                this.applyUi2ServerButton.title = "Gemachte Änderungen von der Oberfläche auf den Server übernehmen\n" + this.marker_Rollback + ": Änderungen an der VG-Konfig werden somit nicht gespeichert!";
            } else {
                this.applyUi2ServerButton.innerHTML = "Anwenden " + this.marker_Right;
                this.applyUi2ServerButton.title = "Gemachte Änderungen von der Oberfläche auf den Server übernehmen";
            }
            this.activButton.style.display = (!this.hasChange_UI_Loadout && this.hasSelectedLoadout() && this.hasChangedProfile()) ? "" : "none";
            //this.deleteButton.style.display = this.hasSelectedLoadout() ? "" : "none";
            this.updateProfileName();
            await this.revalidateAll();
        }

        static hasSelectedLoadout() {
            return this.loadOutSelect.value !== "";
        }

        static hasChangedProfile() {
            return EquipConfig.getCurrentLoadoutName() !== this.loadOutSelect.value;
        }

        static getCurrentSelectedLoadoutName() {
            return this.loadOutSelect.value;
        }

        static async revalidateAll() {
            this.clearErrors();
            const loadout = await EquipConfig.getSelectedLoadout()
            console.log("[" + Mod.modname + "] REVALIDATE ALL", loadout);
            for (const [slotName, itemOrList] of Object.entries(loadout.equip)) {
                EquipConfig.checkValidationOnEquip(slotName, true);
            }
            VGKonfig.checkValidationAll();
        }

        static errors = {};
        static DEBUG_ERROR_REPORTING = false;

        static hasErrors() {
            return Object.keys(this.errors).length > 0;
        }

        static reportProblem(id, msg) {
            if (this.DEBUG_ERROR_REPORTING) console.warn("[" + id + "] Report problem: " + msg);
            this.errors[id] = msg;
            this.updateErrorMsg();
        }

        static removeError(id) {
            if (this.DEBUG_ERROR_REPORTING && this.errors[id]) console.warn("[" + id + "] Remove problem");
            delete this.errors[id];
            this.updateErrorMsg();
        }

        static clearErrors() {
            if (this.DEBUG_ERROR_REPORTING) console.warn("Clear all errors");
            this.errors = {};
            this.updateErrorMsg();
        }

        static updateErrorMsg() {
            this.warningPanel.innerHTML = Object.entries(this.errors).sort().map(a => a[1]).join("<br>");
        }
    }

    class SelectOptimizer {

        static async init() {
            const _this = this;
            await _.Libs.useJQueryUI();
            _.Libs.betterSelect2(document.getElementsByName("validate_profile_id")[0]);

            const errorMsgBox = document.getElementsByClassName("message_error")[0];
            if (errorMsgBox) errorMsgBox.classList.add("combatnote_msg");

            const currentLoadoutName = EquipConfig.getCurrentLoadoutName();
            if (currentLoadoutName) {
                const loadout = await EquipConfig.getLoadout(currentLoadoutName);
                if (!loadout) {
                    EquipConfig.setCurrent(undefined, true);
                } else {
                    const vgs = loadout.vgs;
                    if (vgs) VGKonfig.syncWithLoadout(vgs);
                }
            }

            const allSlots = FormHelper.getAllExistingSlots();
            console.log("______________");
            for (const [slotName, slotIdx] of allSlots) {
                const selectInput = FormHelper.getSelectField(slotName, slotIdx);
                console.log("SelectInput ", selectInput);
                const defaultInput = FormHelper.getDefaultInput(slotName, slotIdx);
                defaultInput.setAttribute("_name", FormHelper.selectField_getSelectedItemName(selectInput));
                this.addSlotImagesToSelect(selectInput);
                this.rearrangeOptions(selectInput);

                // select2 scheint das standard-change event zu verbrauchen, weshalb wir hierüber gehen müssen
                selectInput.onchange = function (evt) {
                    const event = new CustomEvent("change2", evt);
                    selectInput.dispatchEvent(event);
                }
                selectInput.addEventListener("change2", async function () {
                    VGKonfig.onEquipSelectChange(slotName, slotIdx);
                    EquipConfig.onEquipSlotChanged(slotName, slotIdx, false);
                    await ControlBar.onDataChange();
                    FormHelper.fieldChanged(slotName, selectInput);
                    for (const cur of selectInput.parentElement.querySelectorAll("img")) {
                        if (cur.tagName === "IMG" && cur.src.includes("/gem_")) {
                            cur.remove();
                        }
                    }
                    const firstZustandImgElem = selectInput.parentElement.children[0];
                    firstZustandImgElem.src = "/wod/css//skins/skin-8/images/icons/zustand_leer.gif";
                    const curItemId = FormHelper.selectField_getSelectedValue(selectInput);
                    if (curItemId) {
                        const parent = selectInput.parentElement;
                        const lastElem = parent.querySelector("input[type='submit']");
                        const slotImages = GemHandler.getSlotImagesSrcs(curItemId);
                        if (slotImages) {
                            for (const cur of slotImages) {
                                const img = document.createElement("img");
                                img.src = cur;
                                parent.insertBefore(img, lastElem);
                            }
                        }
                    }

                });
                _.Libs.betterSelect2(selectInput, {templateResult: _this.addSlotImgs});

                _.UI.addClearButtonForSelect(selectInput, selectInput.options[0].value);
                selectInput.previousSibling.style.display = "none";
                this.addLockButtonForSelect(selectInput, slotName);
            }
            await this.initialCheckLockedItems();

            await ControlBar.onDataChange(); // Initial
            FormHelper.sortInOrderInitial();
        }

        static async initialCheckLockedItems() {
            // auto-release items-ids die nicht mehr equipped sind
            const lockedItems = _.util.cloneObject(EquipConfig.getLockedItems());
            const initialEquipped = FormHelper.getEquipServer_OnlyIds();
            for (const value of Object.values(initialEquipped)) {
                if (Array.isArray(value)) {
                    for (const listValue of value) {
                        delete lockedItems[listValue];
                    }
                } else {
                    delete lockedItems[value];
                }
            }
            // Release non-equipped items
            for (const value of Object.keys(lockedItems)) {
                await EquipConfig.setUnlocked(value);
            }
        }

        static addLockButtonForSelect(selectInput, slotName) {
            const container = selectInput.parentElement;

            const getSelectedId = function () {
                return FormHelper.selectField_getSelectedValue(selectInput);
            }

            const getSelectedName = function () {
                return FormHelper.selectField_getSelectedItemName(selectInput);
            }

            const isSelectedVG = function () {
                const itemName = FormHelper.selectField_getSelectedItemName(selectInput);
                return _.WoDItemDb.isVGName(itemName);
            }
            const isResetItem = EquipConfig.isResetItem(getSelectedName());

            const unlockButton = document.createElement("span");
            unlockButton.innerHTML = "🔒";
            unlockButton.style.cursor = "pointer";
            const checkIsLocked = function (initial) {
                if (isResetItem || EquipConfig.isLocked(getSelectedId())) {
                    container.insertBefore(unlockButton, selectInput);
                } else if (container.contains(unlockButton)) {
                    container.removeChild(unlockButton);
                }
                if (!initial) FormHelper.fieldChanged(slotName, selectInput);
            }
            unlockButton.title = "Dieser Gegenstand ist festgestellt und wird bei einem Loadout laden beibehalten.\nDiese Einstellung speichert sich sofort und braucht nicht über das Loadout gespeichert werden";
            checkIsLocked(true);

            if (!isResetItem) {
                unlockButton.onclick = async function () {
                    await EquipConfig.setUnlocked(getSelectedId());
                    checkIsLocked();
                }
                let currentValue = getSelectedId();
                selectInput.addEventListener("change2", async chgEvt => {
                    if (!isSelectedVG()) {
                        if (EquipConfig.isLocked(currentValue)) {
                            await EquipConfig.setLocked(getSelectedId(), slotName);
                        } else {
                            await EquipConfig.setUnlocked(getSelectedId(), slotName);
                        }
                    } else {
                        checkIsLocked();
                    }
                });
            }

            const lockButton = _.UI.createButton("<span style='font-size:1.4em'>🔒</span>", async function () {
                if (DEBUG) console.log("Lock Button clicked! " + getSelectedId());
                lockButton.style.display = "none";
                await EquipConfig.setLocked(getSelectedId(), slotName);
                checkIsLocked();
            });
            lockButton.title = "Dieser Gegenstand wird festgestellt und wird bei einem Loadout laden beibehalten.\nDiese Einstellung speichert sich sofort und braucht nicht über das Loadout gespeichert werden";

            const anchor = document.createElement("span");
            anchor.style.display = "inline-block";
            anchor.style.position = "absolute";
            anchor.style.height = "100%";
            anchor.style.zIndex = 10;

            lockButton.style.display = "none";
            if (!isResetItem) {
                container.addEventListener("mouseenter", function () {
                    if (EquipConfig.isResetItem(getSelectedName()) || EquipConfig.isLocked(getSelectedId()) || isSelectedVG()) return; // bereits gelocked
                    if (selectInput.options[selectInput.selectedIndex].text !== "") lockButton.style.display = "";
                });
                container.addEventListener("mouseleave", function () {
                    lockButton.style.display = "none";
                });
            }
            container.style.position = "relative";
            selectInput.parentElement.insertBefore(anchor, selectInput);
            anchor.append(lockButton);
            lockButton.style.position = "absolute";
            lockButton.style.left = "-14px";
            lockButton.style.top = "-3px";
            return lockButton;
        }

        static rearrangeOptions(selectField) {
            const vgs = [];
            const nonVgs = [];
            for (const cur of selectField.querySelectorAll("option")) {
                if (_.WoDItemDb.isVGName(cur.innerHTML)) {
                    vgs.push(cur);
                } else {
                    nonVgs.push(cur);
                }
            }

            selectField.innerHTML = "";
            if (nonVgs.length > 0) {
                selectField.innerHTML += nonVgs.map(a => a.outerHTML).join();
            }
            if (vgs.length > 0) {
                const header = "<option disabled>⎯⎯⎯⎯⎯⎯⎯ Verbrauchsgegenstände ⎯⎯⎯⎯⎯⎯⎯</option>"
                selectField.innerHTML += header + vgs.map(a => a.outerHTML).join();
            }
        }

        static addSlotImagesToSelect(select) {
            let selectedId;
            for (const [idx, option] of Object.entries(select.options)) {
                if (Number(idx) === 0) {
                    selectedId = -Number(option.value);
                } else {
                    let curId;
                    if (Number(option.value) === 0) {
                        curId = selectedId;
                    } else {
                        curId = Number(option.value);
                    }
                    const slotImages = GemHandler.getSlotImagesSrcs(curId);
                    if (slotImages) option.setAttribute("slotImgs", slotImages.map(src => "<img src='" + src + "'/>").join(""));
                }
            }
        }

        static addSlotImgs(data) {
            if (data.element !== undefined && data.element.attributes.slotImgs !== undefined) {
                return $('<span>' + data.text + " " + data.element.attributes.slotImgs.value + '</span>');
            } else {
                return data.text;
            }
        }
    }

    class VGKonfig {

        static vgSelects = {};

        static syncWithLoadout(loadoutVGs) {
            for (const [slotName, slotDef] of Object.entries(loadoutVGs)) {
                for (const [vgBaseNameWithGems, amount] of Object.entries(slotDef.items)) {
                    VGKonfig.ensureUpdateVGKonfig(vgBaseNameWithGems, slotName, amount, true);
                }
            }
        }

        static checkValidationAll() {
            for (const [vgBaseNameWithGems, vgCfg] of Object.entries(this.vgSelects)) {
                this.checkValidation(vgBaseNameWithGems);
            }
        }

        static checkValidation(vgBaseNameWithGems) {
            const vgCfg = this.vgSelects[vgBaseNameWithGems];
            if (!vgCfg) {
                ControlBar.removeError(vgBaseNameWithGems);
                return;
            }

            const curEquippedAmount = FormHelper.getEquipUI_All_VGAmount(vgBaseNameWithGems);

            if (curEquippedAmount < vgCfg.amount) {
                ControlBar.reportProblem(vgBaseNameWithGems, GemHandler.getVGFullWithImgs(vgBaseNameWithGems) + " zu wenig ausgerüstet " + curEquippedAmount + " < " + vgCfg.amount);
            } else {
                ControlBar.removeError(vgBaseNameWithGems);
            }
        }

        static getCurrentUiVGKonfig(uiEquip) {
            const vgDefs = {};
            for (const curVgDef of Object.values(this.vgSelects)) {
                const slotName = curVgDef.slotName;
                let slotEntry = vgDefs[slotName];
                if (!slotEntry) {
                    slotEntry = vgDefs[slotName] = {
                        items: {}
                    };
                    const slotCount = FormHelper.getAllSlotCounts()[slotName];
                    const usedSlots = uiEquip[slotName] ? Object.keys(uiEquip[slotName]).length : 0;
                    slotEntry.slots = slotCount - usedSlots; // free slots
                }
                const items = slotEntry.items;
                items[curVgDef.vgBaseNameWithGems] = curVgDef.amount;
            }
            if (Object.keys(vgDefs).length === 0) return;
            return vgDefs;
        }

        static addVGKonfig(vgBaseNameWithGems, slotName, slotIdx, amount) {
            const _this = this;
            const textInput = document.createElement("input");
            textInput.type = "text";
            textInput.maxLength = 3;
            textInput.size = 1;
            let latestValue = amount || 1;
            textInput.value = latestValue;

            const vgKonfig = document.createElement("span");
            vgKonfig.classList.add("nowod");
            vgKonfig.classList.add("VGconfig");
            vgKonfig.innerHTML = "≥ ";
            vgKonfig.append(textInput);

            let availableAmount = FormHelper.getAvailableVGAmount(slotName, vgBaseNameWithGems);
            const amountElem = document.createElement("span");
            if (Number(textInput.value) > Number(availableAmount)) {
                amountElem.innerHTML = "/ <span style='color:red;cursor:help' title='Nicht genügend Items im Lager!'>" + availableAmount + "</span>";
            } else {
                amountElem.innerHTML = "/ <span style='cursor:help' title='Gesamtanzahl der Items im Lager'>" + availableAmount + "</span>";
            }
            vgKonfig.append(amountElem);

            const selectField = FormHelper.getSelectField(slotName, slotIdx);
            let mainElement;
            if (selectField) {
                const td = document.createElement("td");
                selectField.parentElement.parentElement.append(td);
                td.append(vgKonfig);
                mainElement = td;
            } else {
                const lastSelectField = FormHelper.getLastSelectField(slotName);
                if (lastSelectField) { // nur wenn mindestens 1 Slot verfügbar ist
                    let tr = document.createElement("tr");
                    mainElement = tr;
                    tr.innerHTML = "<td></td>";
                    const td = document.createElement("td");
                    tr.append(td);
                    if (FormHelper.isMultiSlot(slotName)) {
                        lastSelectField.parentElement.parentElement.parentElement.append(tr);
                    } else {
                        lastSelectField.parentElement.parentElement.parentElement.insertBefore(tr, lastSelectField.parentElement.parentElement.nextElementSibling);
                    }
                    td.colSpan = 100;
                    td.innerHTML = vgBaseNameWithGems + ": ";
                    td.append(vgKonfig);
                }
            }

            this.vgSelects[vgBaseNameWithGems] = {
                vgBaseNameWithGems: vgBaseNameWithGems,
                slotName: slotName,
                slotIdx: slotIdx,
                amount: latestValue,
                elem: mainElement,
            };

            textInput.onchange = async function () {
                try {
                    let newValue;
                    if (textInput.value === "") {
                        newValue = 0;
                    } else {
                        newValue = Number(textInput.value);
                        if (isNaN(newValue) || (selectField && newValue < 1) || newValue < 0) throw new Errror("Not a valid number");
                    }
                    if (newValue === 0) {
                        _this.remove(vgBaseNameWithGems);
                    } else {
                        latestValue = newValue;
                        _this.vgSelects[vgBaseNameWithGems].amount = newValue;
                    }
                    ControlBar.onDataChange();
                    _this.checkValidation(vgBaseNameWithGems);
                } catch (e) { // reset
                    textInput.value = latestValue;
                }
            }
        }

        /**
         * Stellt sich, dass an der richtigen Stelle die Konfig für den Vebrauchsgegenstand auftaucht
         */
        static ensureUpdateVGKonfig(vgBaseNameWithGems, slotName, amount, initial) {
            const [wantedSlotName, wantedSlotIdx] = this.findFirstVGItem(vgBaseNameWithGems, slotName);
            const existingKonfig = this.vgSelects[vgBaseNameWithGems];
            if (!existingKonfig) {
                this.addVGKonfig(vgBaseNameWithGems, slotName, wantedSlotIdx, amount || 1);
            } else if (existingKonfig.slotIdx !== wantedSlotIdx) {
                existingKonfig.elem.remove();
                if (initial || this.findFirstVGItem(vgBaseNameWithGems, slotName)[1]) { // Behalten nur initial und wenn es noch ein anderes SelectField mit diesem Item existiert
                    this.addVGKonfig(vgBaseNameWithGems, slotName, wantedSlotIdx, existingKonfig.amount);
                } else {
                    delete this.vgSelects[vgBaseNameWithGems];
                }
            }
        }

        static findFirstVGItem(vgBaseNameWithGems, slotName) {
            for (const [curSlotName, slotIdx] of FormHelper.getAllExistingSlots()) {
                if (curSlotName !== slotName) continue;
                const [instanceId, instanceName] = FormHelper.getEquipUI_Slot(curSlotName, slotIdx);
                if (!instanceName) continue;
                const curBaseName = _.WoDItemDb.getItemVGBaseName(instanceName);
                const gems = GemHandler.getGemsFor(instanceId);
                const curBaseNameWithGems = GemHandler.getBaseNameWithGems(curBaseName, gems);
                if (vgBaseNameWithGems === curBaseNameWithGems) {
                    return [curSlotName, slotIdx];
                }
            }
            return [];
        }

        static onEquipSelectChange(slotName, slotIdx) {
            const _this = this;
            // Prüfen ob hier bereits eine Konfiguration vorliegt und diese aktualisieren
            let alreadyChecked;
            for (const [key, def] of Object.entries(_this.vgSelects)) {
                if (def.slotIdx === slotIdx && def.slotName === slotName) {
                    alreadyChecked = def.vgBaseNameWithGems;
                    _this.ensureUpdateVGKonfig(alreadyChecked, slotName);
                    break;
                }
            }

            // Prüfen ob der neue Eintrag einen neuen Wert triggert
            const [instanceId, itemName] = FormHelper.getEquipUI_Slot(slotName, slotIdx);
            if (!itemName || !_.WoDItemDb.isVGName(itemName)) return;
            const vgBaseName = _.WoDItemDb.getItemVGBaseName(itemName);
            const gems = GemHandler.getGemsFor(instanceId);
            const vgBaseNameWithGems = GemHandler.getBaseNameWithGems(vgBaseName, gems);
            if (alreadyChecked !== vgBaseNameWithGems) _this.ensureUpdateVGKonfig(vgBaseNameWithGems, slotName);

            this.checkRemoval(slotName, slotIdx);
        }

        static checkRemoval(slotName, slotIdx) {
            if (!FormHelper.isMultiSlot(slotName)) {
                for (const [vgBaseNameWithGems, vgCfg] of Object.entries(this.vgSelects)) {
                    if (FormHelper.getEquipUI_All_VGAmount(vgBaseNameWithGems) <= 0) {
                        this.remove(vgBaseNameWithGems);
                    }
                }
            }
        }

        static remove(vgBaseNameWithGems) {
            this.vgSelects[vgBaseNameWithGems].elem.remove();
            delete this.vgSelects[vgBaseNameWithGems];
            ControlBar.removeError(vgBaseNameWithGems);
        }

        /**
         * Primäres Ziel: So viel wie nötig, so wenig wie möglich. (Möglichst kleine Stacks aufbrauchen)
         */
        static getDynamicVGs(vgsDef, additionalUsedSlots, debug) {
            if (!vgsDef) return [];
            const result = {};
            if(debug) console.log("vgsDef", vgsDef);
            for (const [slotName, itemsDef] of Object.entries(vgsDef)) {
                // 1. Auswählbare VG-Statistiken zusammenzählen
                const stacksDef = FormHelper.getSelectableVGStatistics(slotName);
                if (debug) console.log("stacksDef", stacksDef);
                if (!stacksDef) continue;
                const slotResult = result[slotName] = [];
                const freeSlots = itemsDef.slots - (additionalUsedSlots[slotName] || 0); // Anzahl verfügbarer Slots
                if (debug) console.log("FREESLOTS " + slotName + ": " + freeSlots);
                const vgsToFillCount = Object.keys(itemsDef.items).length; // Anzahl gewünschter unterschiedlicher VGs
                const additionalSlots = freeSlots - vgsToFillCount;
                if (additionalSlots < 0) console.error("Tasche kann nicht ausreichend gefüllt werden, da nicht genügend Slots für VGs frei sind!");

                const arrTimes = function (nr, times) {
                    const result = [];
                    for (let i = 0; i < times; i++) {
                        result.push(nr);
                    }
                    return result;
                }

                const slotUsages = [];
                let realUsedSlots = 0;

                // 2. Slot-Priorisierung: initial alles zusammenfassen
                for (const [vgBaseNameWithGems, wantedAmount] of Object.entries(itemsDef.items)) {
                    const stackInfo = stacksDef[vgBaseNameWithGems];
                    if (!stackInfo) continue; // ERROR: Keine Stacks um vgBaseName zu bedienen

                    const cur = {
                        name: vgBaseNameWithGems,
                        slots: 1,
                        info: stackInfo,
                        // hier könnte man noch optimieren, da wir eigentlich gar nicht die gesamte StackSizeOrder brauchen, sondern nur soviel wie wir überhaupt Slots zu vergeben haben
                        stackSizeInOrder: Object.entries(stackInfo.stacks).map(a => [Number(a[0]), a[1].length]).sort((a, b) => b[0] - a[0]).flatMap(a => arrTimes(a[0], a[1])),
                        wantedAmount: wantedAmount,
                    };
                    cur.maxAvailable = Number(cur.stackSizeInOrder[0]); // cur.slots - 1
                    cur.prio = this.#priority(cur);
                    slotUsages.push(cur);
                    realUsedSlots++;
                }
                if (debug) console.log("Initial SlotUsage: ", _.util.cloneObject(slotUsages));

                // 3. Slot-Priorisierung: Die noch freien Slots vergeben
                if (slotUsages.length === 0) continue; // nix zu nix vergeben
                for (let i = 0, l = freeSlots - realUsedSlots; i < l; i++) {
                    const best = slotUsages.reduce(function (prev, current) {
                        return (prev && prev.prio > current.prio) ? prev : current
                    }); //returns object
                    if (debug) console.log("Add Slot for " + best.name + " prio:" + best.prio);
                    best.slots++;
                    // Es wird der max Stack verbraucht
                    best.maxAvailable += Number(best.stackSizeInOrder[best.slots - 1]);
                    best.prio = this.#priority(best);
                }
                if (debug) console.log("SlotUsages: " + slotName, slotUsages);

                // 4. Knappsack-Vergabe
                for (const slotUsage of slotUsages) {
                    const wantedAmount = slotUsage.wantedAmount;
                    const numberArray = Object.entries(slotUsage.info.stacks).reduce((map, a) => {
                        map[a[0]] = a[1].length;
                        return map;
                    }, {});
                    const kResult = this.#getKnappsack(numberArray, slotUsage.slots, wantedAmount);
                    if (debug) console.log("Knappsack: ", kResult, slotUsage);
                    for (const [key, value] of Object.entries(kResult[1])) {
                        for (let i = 0; i < value; i++) {
                            slotResult.push({
                                id: slotUsage.info.stacks[key][i],
                                name: slotUsage.name,
                            });
                        }
                    }
                }
            }
            // console.log("RESULTS: ", result);
            return result;
        }

        /**
         * Bewertet die Priorität, ob noch ein weiterer Slot konsumiert werden sollte.
         */
        static #priority(slotUsage) {
            const stacksInfo = slotUsage.info;
            const stackCount = stacksInfo.stackCount;
            const alreadyConsumedSlots = slotUsage.slots;
            if (alreadyConsumedSlots >= stackCount) return 0; // Wir haben gar keinen weiteren Stack mehr
            const wantedAmount = slotUsage.wantedAmount;
            const maxAvailableStackSize = slotUsage.maxAvailable;
            if (wantedAmount > maxAvailableStackSize) return Number.MAX_VALUE; // Wir brauchen auf jeden Fall einen weiteren Slot
            const minStackSizeFound = stacksInfo.min;
            const maxStackSizeFound = stacksInfo.max;
            const stackSize = stacksInfo.stackSize; // max stacksize in general
            const amountSum = stacksInfo.sum; // Anzahl an VGs
            const avgStackCountInPercent = (amountSum / stackCount) / stackSize; // in percent
            const alreadyMinConsumed = this.#getMinAmount(slotUsage.info.stacks, alreadyConsumedSlots);
            // wie viel % ist bereits mit der minimalen Slot-Befüllung erfüllt?
            const coveredWantedAmountPercentBefore = alreadyMinConsumed / wantedAmount;
            const coveredWantedAmountPercentAfter = this.#getMinAmount(slotUsage.info.stacks, alreadyConsumedSlots + 1) / wantedAmount;
            const priority = 1 / coveredWantedAmountPercentAfter;
            //console.log("Priority: ", stacksInfo, slotUsage, alreadyMinConsumed, slotUsage.wantedAmount, priority);
            return priority;
        }

        static #getMinAmount(stacks, stackNumber) {
            const consumed = {};
            let result = 0;
            for (let i = 0; i < stackNumber; i++) {
                for (const [size, stackArray] of Object.entries(stacks)) {
                    if ((consumed[size] || 0) < stackArray.length) {
                        consumed[size] = (consumed[size] || 0) + 1;
                        result += Number(size);
                        break;
                    }
                }
            }
            return result;
        }

        /**
         * Es soll in Summe mindestens X aber nicht weniger erreicht werden.
         * Es sollen genau 'count'-Items verwendet werden.
         * NumberArray: {1: 2, 2: 4}
         */
        static #getKnappsack(numberArray, count, X) {
            const availableNumbers = Object.keys(numberArray);
            const resultArr = [];
            const resultMap = {};
            let resultCount = 0;

            let prev;
            do { // take the smallest available
                prev = resultCount;
                for (const cur of availableNumbers) {
                    if (numberArray[cur] > (resultMap[cur] || 0)) {
                        const add = Number(cur);
                        resultCount += add;
                        resultArr.push(add);
                        resultMap[cur] = (resultMap[cur] || 0) + 1;
                        break;
                    }
                }
            } while (resultArr.length < count && resultCount > prev);
            if (resultCount >= X || resultArr.length !== count) return [resultArr, resultMap, resultCount]; // Ziel erreicht oder Abbruch

            const increaseANumber = function () {
                // increase one number
                for (let i = resultArr.length - 1; i >= 0; i--) {
                    const oldNumber = resultArr[i];
                    for (const cur of availableNumbers) {
                        const newNumber = Number(cur);
                        if (oldNumber >= newNumber) continue; // erstmal eine größere Zahl finden
                        if (numberArray[cur] > (resultMap[cur] || 0)) { // ist noch eine verfügbar
                            resultCount += (newNumber - oldNumber);
                            resultArr[i] = newNumber;
                            resultMap[oldNumber] -= 1;
                            if (resultMap[oldNumber] === 0) delete resultMap[oldNumber];
                            resultMap[cur] = (resultMap[cur] || 0) + 1;
                            return true;
                        }
                    }
                }
            }

            do {
                prev = resultCount;
                const increased = increaseANumber();
            } while (resultCount > prev && resultCount < X);

            return [resultArr, resultMap, resultCount];
        }

    }

    class EquipConfig {

        static #heroId;
        static #heroName;
        static #myWorld;
        static #equipConfigs; // save(), load()
        static #serverEquip;
        static #serverEquipOhneVGs;
        static #serverEquipUniqueVgs;

        static CHECK_MODE = {
            EVERY_RUN: "eachRun", // jeden Run sollte die Konfig geprüft werden (DEFAULT)
            HOURS: "hours", // nach einer bestimmten Stundenzahl sollte die Konfig geprüft werden
            NONE: "none", // ausgeschaltet
        }

        static get() {
            return this.#equipConfigs;
        }

        static async init() {
            this.#heroId = _.WoD.getMyHeroId();
            this.#myWorld = _.WoD.getMyWorld();
            this.#heroName = _.WoD.getMyHeroName();
            await this.#load();
            if (!this.#equipConfigs) {
                this.#equipConfigs = {
                    id: this.#myWorld + this.#heroId,
                    loadouts: {}
                }
                await this.#save();
            } else {
                // Migration-Skript only need once to check
                for (const cur of Object.values(this.#equipConfigs.loadouts)) {
                    cur.tsSaved = cur.tsSaved || cur.ts;
                }
            }
            this.#equipConfigs.name = this.#heroName;
            [this.#serverEquipOhneVGs, this.#serverEquipUniqueVgs] = FormHelper.getEquipUI_All_OnlyIds(1);
            this.#serverEquip = FormHelper.getEquipServer_OnlyIds();
            if (DEBUG) console.log("Loaded Equip: ", this.#serverEquip);
        }

        static async onEquipSlotChanged(slotName, slotIdx) {
            const loadout = await this.getCurrentLoadout();
            if (!loadout) return;
            const equip = loadout.equip;
            const isMultiSlot = FormHelper.isMultiSlot(slotName);
            if (!isMultiSlot) {
                this.checkValidationOnEquipSlot(equip, slotName, slotIdx);
            } else {
                this.checkValidationOnEquip(slotName);
            }
        }

        static withSlotDeactivation() {
            return this.#equipConfigs.deactivatedSlots;
        }

        static getSlotDeactivations() {
            if (!this.#equipConfigs.deactivatedSlots) return {};
            return this.#equipConfigs.deactivatedSlots;
        }

        static useSlotWithinApplyEquip(slotName) {
            return !this.isSlotDeactivated(slotName) && (FormHelper.isMultiSlot(slotName) || !this.hasResetEquip(slotName));
        }

        static getLockedItems() {
            if (!this.#equipConfigs.lockedItems) return {};
            return this.#equipConfigs.lockedItems;
        }

        static isLocked(itemId) {
            itemId = Number(itemId);
            return this.getLockedItems()[itemId] || false;
        }

        static getLockedSlotCount(slotName) {
            let count = 0;
            for (const cur of Object.values(this.getLockedItems())) {
                if (cur === slotName) count++;
            }
            return count;
        }

        static isResetItem(itemName) {
            if (typeof itemName !== "string") throw new Error("isResetItem: Name wurde nicht übermittelt! " + itemName);
            return itemName.startsWith("!!");
        }

        static async setLocked(itemId, slotName) {
            itemId = Number(itemId);
            const lockedItems = this.#equipConfigs.lockedItems || (this.#equipConfigs.lockedItems = {});
            lockedItems[itemId] = slotName;
            await this.#save();
        }

        static async setUnlocked(itemId) {
            itemId = Number(itemId);
            const lockedItems = this.#equipConfigs.lockedItems || (this.#equipConfigs.lockedItems = {});
            delete lockedItems[itemId];
            await this.#save();
        }

        static hasResetEquip(slotName) {
            FormHelper.getEquipUI_All_WithFullInformation()
        }

        /**
         * Wird für die Validierung benutzt
         */
        static isSlotDeactivated(slotName) {
            const deactivations = this.getSlotDeactivations();
            if (!deactivations) return false;
            return deactivations[slotName];
        }

        static async isUptodate() {
            // Das aktuelle Loadout fehlerfrei
            if (!ControlBar.hasErrors()) {
                const loadout = EquipConfig.getSelectedLoadout();
                if (!loadout.fs) loadout.fs = FormHelper.getAllSlotCountsOnlyMultislots(); // only migration for .fs
                EquipConfig.getLoadoutFromUI()
                await EquipConfig.setCurrentTimestamps(false);
                await EquipConfig.setErrors(undefined, true);
            } else {
                await EquipConfig.setErrors(ControlBar.errors, true);
            }
        }

        /**
         * 1: dirty
         * -1: nicht dirty
         * 0: unbekannt
         * undefined: nicht relevant
         */
        static async isDirty(myEquip, currentNextDungeonTime) {
            const lastSaved = myEquip.ts;
            const dirtyMode = myEquip.dirtyMode || this.CHECK_MODE.EVERY_RUN;
            //console.log("AAAA", dirtyMode, myEquip);
            if (dirtyMode.startsWith(this.CHECK_MODE.HOURS)) {
                const hours = dirtyMode.split(":");
                const result = (currentNextDungeonTime - lastSaved || 0) / 3600000 > hours;
                return result ? 1 : -1;
            }
            switch (dirtyMode) {
                case this.CHECK_MODE.EVERY_RUN:
                    const nxtDngTimeOnSave = myEquip.next;
                    const result = this.isEquipTimeNonDirty(lastSaved, nxtDngTimeOnSave, currentNextDungeonTime);
                    //console.log("CHECKTIME", result, lastSaved, nxtDngTimeOnSave, currentNextDungeonTime)
                    if (result === true) return -1;
                    else if (result === false) return 1;
                    else return 0;
                case this.CHECK_MODE.NONE:
                    return;
            }
        }

        /**
         * Wir nehmen hier das Interval, falls die DungeonZeit beim Speichern der Ausrüstung noch nicht verkürzt wurde.
         */
        static #isSameDungeonInterval(time1, time2, hours) {
            return Math.abs(time1 - time2) < (hours * 3600000);
        }

        // equipSaveTime und currentNextDungeonTime sind immer gesetzt
        static isEquipTimeNonDirty(equipSaveTime, nextDungeonTimeOnEquipSave, currentNextDungeonTime) {
            if (nextDungeonTimeOnEquipSave) return this.#isSameDungeonInterval(nextDungeonTimeOnEquipSave, currentNextDungeonTime, 5);
            // nextDungeonTimeOnEquipSave ist leer, wenn zu dem Zeitpunkt des Ausrüstungsspeicherns kein Dungeon gesetzt war
            const diffInHours = (currentNextDungeonTime - equipSaveTime) / 3600000;
            if (diffInHours < 6.5) return true;
            if (diffInHours > 10) return false;
        }

        static async checkValidationOnEquip(slotName, initial) {
            if (EquipConfig.isSlotDeactivated(slotName)) return;
            const loadout = await EquipConfig.getSelectedLoadout()
            if (!loadout) return;

            let equippedIds = FormHelper.getEquipUI_All_OnlyIds()[slotName];
            if (!equippedIds || !Array.isArray(equippedIds)) equippedIds = [equippedIds];

            const checkExists = function (itemDef) {
                if (!equippedIds.includes(itemDef.id)) {
                    if (initial) {
                        const link = _.WoD.createItemLink(itemDef.name);
                        ControlBar.reportProblem(itemDef.id, "Fehlender Gegenstand [" + slotName + "]: " + link.outerHTML);
                    }
                } else {
                    ControlBar.removeError(itemDef.id);
                }
            }
            const slotDef = loadout.equip[slotName];
            if (!slotDef) return;
            if (Array.isArray(slotDef)) {
                for (const itemDef of slotDef) {
                    checkExists(itemDef);
                }
            } else {
                checkExists(slotDef);
            }
        }

        static async checkValidationOnEquipSlot(loadOutEquip, slotName, slotIdx, initial) {
            if (EquipConfig.isSlotDeactivated(slotName)) return;
            const [instanceId, itemName] = FormHelper.getEquipUI_Slot(slotName, slotIdx);
            const wantedId = loadOutEquip[slotName] && loadOutEquip[slotName].id;
            const wantedName = loadOutEquip[slotName] && loadOutEquip[slotName].name;
            if (wantedId !== instanceId) {
                if (initial) ControlBar.reportProblem(wantedId, slotName + " fehlt das Item: " + wantedName);
            } else {
                ControlBar.removeError(wantedId);
            }
        }

        static async getCurrentLoadout() {
            const loadoutName = this.getCurrentLoadoutName();
            if (!loadoutName) return;
            return await this.getLoadout(loadoutName);
        }

        static async getSelectedLoadout() {
            const loadoutName = ControlBar.getCurrentSelectedLoadoutName();
            if (!loadoutName) return;
            return await this.getLoadout(loadoutName);
        }

        static getLoadoutFromUI() {
            const equipConfig = {
                equip: FormHelper.getEquipUI_All_WithFullInformation(true),
                fs: FormHelper.getAllSlotCountsOnlyMultislots()
            }
            const vgDefs = VGKonfig.getCurrentUiVGKonfig(equipConfig.equip);
            if (vgDefs) equipConfig.vgs = vgDefs;
            return equipConfig;
        }

        static differs_UI_Server() {
            const currentUiEquip = FormHelper.getEquipUI_All_OnlyIds();
            const previousEquip = this.#serverEquip;
            const result = !_.util.deepEqual(currentUiEquip, previousEquip);
            if (DEBUG) console.log("differs_UI_Server", result, previousEquip, currentUiEquip);
            return result;
        }

        static differs_UI_Server_OhneVGs() {
            const currentUiEquip = FormHelper.getEquipUI_All_OnlyIds();
            const previousEquip = this.#serverEquipOhneVGs;
            const result = !_.util.deepEqual(currentUiEquip, previousEquip);
            if (DEBUG) console.log("differs_UI_Server_OhneVGs", result, previousEquip, currentUiEquip);
            return result;
        }

        static async differs_Loadout_Server(loadOutName) {
            loadOutName = loadOutName || this.getCurrentLoadoutName();
            const [loadoutEquip, loadoutVgs] = await this.#getSnapshotFromLoadout(loadOutName);
            if (!loadoutEquip) return true;
            return this.#differsEquips(this.#serverEquipOhneVGs, loadoutEquip, "differs_Loadout_Server");
        }

        /**
         * Überprüft die Instanz-Ids der nicht VGs, dazu noch die VG-Konfigs
         */
        static async differs_UI_Loadout(loadOutName) {
            const [currentUiEquip, uniqueVGs] = FormHelper.getEquipUI_All_OnlyIds(1);
            loadOutName = loadOutName || this.getCurrentLoadoutName();
            const [loadoutEquip, loadoutVgs] = await this.#getSnapshotFromLoadout(loadOutName);
            if (!loadoutEquip) return [false, false];
            return [this.#differsEquips(currentUiEquip, loadoutEquip, "differs_UI_Loadout_Equip"), this.#differsVGConfig(VGKonfig.getCurrentUiVGKonfig(currentUiEquip), loadoutVgs, "differs_UI_Loadout_VGKonfig")]
        }

        static async #getSnapshotFromLoadout(loadOutName) {
            if (!loadOutName) return [];
            const currentEquipCfg = await this.getLoadout(loadOutName);
            if (!currentEquipCfg) return [];
            const storeEquip = {};
            for (const [key, value] of Object.entries(currentEquipCfg.equip)) {
                if (Array.isArray(value)) {
                    const list = [];
                    storeEquip[key] = list;
                    for (const cur of value) {
                        list.push(cur.id);
                    }
                    list.sort();
                } else {
                    storeEquip[key] = value.id;
                }
            }
            return [storeEquip, currentEquipCfg.vgs];
        }

        static #differsEquips(equip1, equip2, debugMethod) {
            let result = !_.util.deepEqual(equip1, equip2);
            if (DEBUG) console.log(debugMethod, result, equip1, equip2);
            return result;
        }

        static #differsVGConfig(vgCfg1, vgCfg2, debugMethod) {
            let result = false;
            vgCfg1 = this.#withoutFreeSlots(vgCfg1);
            vgCfg2 = this.#withoutFreeSlots(vgCfg2);
            if (vgCfg1 || vgCfg2) {
                result = !_.util.deepEqual(vgCfg1, vgCfg2);
            }
            if (DEBUG) console.log(debugMethod, result, vgCfg1, vgCfg2);
            return result;
        }

        /**
         * Unabhängig von den freien Slots
         */
        static #withoutFreeSlots(vgCfg) {
            if (!vgCfg) return;
            const result = _.util.cloneObject(vgCfg);
            for (const [slotName, itemCfg] of Object.entries(vgCfg)) {
                delete itemCfg.slots;
            }
            return result;
        }

        static getCurrentLoadoutName() {
            return this.#equipConfigs.current;
        }

        static getLoadouts() {
            return this.#equipConfigs.loadouts;
        }

        static async setCurrentTimestamps(directSave) {
            const now = new Date().getTime();
            this.#equipConfigs.ts = now;
            const current = this.#equipConfigs.current;
            if (current) this.#equipConfigs.loadouts[current].ts = now;
            this.#equipConfigs.next = _.WoD.getNaechsteDungeonZeit(true);
            if (directSave) await MyStorage.equipHero.setValue(this.#equipConfigs);
        }

        static async setErrors(errors, directSave) {
            if (errors) this.#equipConfigs.curErrors = errors;
            else delete this.#equipConfigs.curErrors;
            if (directSave) await MyStorage.equipHero.setValue(this.#equipConfigs);
        }

        static async setCurrent(profileName, directSave) {
            this.#equipConfigs.current = profileName;
            this.#equipConfigs.checkMode = this.CHECK_MODE.EVERY_RUN;
            this.setCurrentTimestamps(directSave);
        }

        static async hasLoadout(loadoutName) {
            return this.#equipConfigs.loadouts[loadoutName];
        }

        static async renameLoadout(previousLoadoutname, nextLoadoutname) {
            const loadout = await this.getLoadout(previousLoadoutname);
            loadout.id = this.getLoadoutId(nextLoadoutname);
            loadout.name = nextLoadoutname;
            await MyStorage.equipLoadout.setValue(loadout);

            const prevCfg = this.#equipConfigs.loadouts[previousLoadoutname];
            delete this.#equipConfigs.loadouts[previousLoadoutname];
            this.#equipConfigs.loadouts[nextLoadoutname] = prevCfg;
            if (previousLoadoutname === this.getCurrentLoadoutName()) {
                this.setCurrent(nextLoadoutname, false);
            }
            await this.#save();
        }

        static async getLoadout(loadoutName) {
            const id = this.getLoadoutId(loadoutName);
            return await MyStorage.equipLoadout.getValue(id);
        }

        static async deleteLoadout(loadoutName) {
            const id = this.getLoadoutId(loadoutName);
            delete this.#equipConfigs.loadouts[loadoutName];
            if (this.#equipConfigs.current === loadoutName) {
                delete this.#equipConfigs.current;
            }
            await MyStorage.equipLoadout.deleteValue(id);
            await this.#save();
        }

        static async saveCurrentToLoadout(profileName, equipConfig) {
            equipConfig.id = this.getLoadoutId(profileName);
            equipConfig.name = profileName;
            const now = new Date().getTime();
            this.#equipConfigs.loadouts[profileName] = {
                ts: now, // last used
                tsSaved: now, // last saved
            }
            this.setCurrent(profileName, false);
            equipConfig.ts = now;
            await MyStorage.equipHero.setValue(this.#equipConfigs);
            await MyStorage.equipLoadout.setValue(equipConfig);
        }

        static getLoadoutId(profileName) {
            return this.#myWorld + this.#heroId + "|" + profileName;
        }

        static async loadIt(heroId, world) {
            return await MyStorage.equipHero.getValue(world + heroId);
        }

        static async #load() {
            this.#equipConfigs = await MyStorage.equipHero.getValue(this.#myWorld + this.#heroId);
        }

        static async #save() {
            await MyStorage.equipHero.setValue(this.#equipConfigs);
        }

    }

    /**
     * Gibt Informationen zu Veredelungen der Gegenstände heraus
     */
    class GemHandler {

        static slotElements;

        static init() {
            this.slotElements = this.#getSlotElements();
        }

        static getSlotImagesSrcs(itemId) {
            const slotInfoTR = this.slotElements[itemId];
            if (slotInfoTR) {
                let slotImages = [];
                const imgs = slotInfoTR.childNodes[3].querySelectorAll('img');
                for (const curImg of imgs) {
                    slotImages.push(curImg.src);
                }
                return slotImages;
            }
        }

        static getGemsFor(itemId) {
            const vm = this.slotElements[itemId];
            if (!vm) return;
            return vm.querySelector("td[name='item_gems']").textContent;
        }

        static getVGFullWithImgs(vgBaseNameWithGems) {
            const [vgBaseName, gems] = this.getBaseNameAndGems(vgBaseNameWithGems);
            if (!gems) return vgBaseName;
            let result = vgBaseName + " ";
            for (let i = 0, l = gems.length; i < l; i++) {
                result += "<img src='/wod/css/icons/WOD/gems/gem_" + gems[i] + ".png' />";
            }
            return result;
        }

        static getBaseNameAndGems(vgBaseNameWithGems) {
            const idx = vgBaseNameWithGems.lastIndexOf("|");
            if (!idx) return [vgBaseNameWithGems, undefined];
            return vgBaseNameWithGems.split("|");
        }

        static getBaseNameWithGems(vgBaseName, gems) {
            if (!gems) return vgBaseName;
            return vgBaseName + "|" + gems;
        }

        static hasGems(vgBaseNameWithGems) {
            return vgBaseNameWithGems.includes("|");
        }

        static #getSlotElements() {
            const result = {};
            const trs = document.getElementsByName('ITEMS_LOCATION')[0].getElementsByTagName('tr');
            for (const curTr of trs) {
                const id = Number(curTr.childNodes[0].innerHTML);
                result[id] = curTr;
            }
            return result;
        }
    }

    class FormHelper {

        static getTheForm() {
            return document.getElementsByName("the_form")[0];
        }

        static #slotMapping = {
            kopf: "Kopf",
            ohren: "Ohren",
            brille: "Brille",
            hals: "Halskette",
            torso: "Torso",
            schaerpe: "Gürtel",
            umhang: "Umhang",
            rucksack: "Schultern",
            arme: "Arme",
            hand: "Handschuhe",
            beide_haende: "Beide Hände",
            waffen_hand: "Waffenhand",
            schild_hand: "Schildhand",
            beine: "Beine",
            fuss: "Füße",
            orden: "Orden",
            tasche: "Tasche",
            ring: "Ringe",
        }

        static getAllPotentialSlotNames() {
            return Object.keys(this.#slotMapping);
        }

        static getRealSlotName(slotName) {
            return this.#slotMapping[slotName] || "???";
        }

        static getSelectField(slotName, slotIdx) {
            return this.getTheForm()["LocationEquip[go_" + slotName + "][" + slotIdx + "]"];
        }

        static getDefaultInput(slotName, slotIdx) {
            return document.getElementsByName("LocationDefault[go_" + slotName + "][" + slotIdx + "] ")[0]; // leerzeichen am Ende
        }

        static isMultiSlot(slotName) {
            return slotName === "ring" || slotName === "orden" || slotName === "tasche";
        }

        static getLastSelectField(slotName) {
            let lastSlotIdx;
            for (const [curSlotName, curSlotIdx] of FormHelper.getAllExistingSlots()) {
                if (curSlotName === slotName) lastSlotIdx = curSlotIdx;
            }
            return FormHelper.getSelectField(slotName, lastSlotIdx);
        }

        static getAvailableVGAmount(slotName, vgBaseNameWithGems) {
            let availableAmount = FormHelper.getSelectableVGStatistics(slotName);
            if (!availableAmount) return 0;
            availableAmount = availableAmount[vgBaseNameWithGems];
            if (!availableAmount) return 0;
            return availableAmount.sum;
        }

        static getEquipUI_All_VGAmount(vgBaseNameWithGems) {
            let result = 0;
            for (const [slotName, slotIdx] of this.getAllExistingSlots()) {
                const [itemId, itemName] = this.getEquipUI_Slot(slotName, slotIdx);
                if (!itemName) continue;
                let [curVgBaseName, amount, max] = _.WoDItemDb.getItemVGInfos(itemName);
                if (GemHandler.hasGems(vgBaseNameWithGems)) curVgBaseName = GemHandler.getBaseNameWithGems(curVgBaseName, GemHandler.getGemsFor(itemId));
                if (!vgBaseNameWithGems || curVgBaseName !== vgBaseNameWithGems) continue;
                result += Number(amount);
            }
            return result;
        }

        /**
         * @return [itemId, itemName] (can be [] if no item is selected)
         */
        static getEquipUI_Slot(slotName, slotIdx) {
            const cur = this.getSelectField(slotName, slotIdx);
            const option = cur.options[cur.selectedIndex];
            if (!option.text) return [];
            const unselectOption = cur.options[0];
            const itemId = Number(cur.value) || (-Number(unselectOption.value));
            return [itemId, FormHelper.option_getItemName(option)];
        }

        static getEquipUI_All_WithFullInformation(ignoreVGs) {
            return this.#getEquipWithFullInformation("Equip", ignoreVGs);
        }

        static getEquipUI_All_OnlyIds(separatedVgMode) {
            return this.#getEquipCfgIds("Equip", separatedVgMode);
        }

        /**
         * Gibt die vorherig ausgewählten IDs zurück, also die, die auf dem Server gespeichert sind.
         * {
         *  [slotName]: itemId || [itemId], // direkt oder als array (bei multislot)
         * }
         */
        static getEquipServer_OnlyIds() {
            return this.#getEquipCfgIds("Default", false);
        }

        static getEquipServer_All_WithFullInformation(ignoreVGs) {
            return this.#getEquipWithFullInformation("Default", ignoreVGs);
        }

        /**
         * Gibt die vorherig ausgewählten IDs zurück, also die, die auf dem Server gespeichert sind.
         * {
         *  [slotName]: {id: itemId, name: name} || [{id: itemId, name: name}] // ein array für multislots
         * }
         */
        static #getEquipWithFullInformation(target, ignoreVGs) {
            const type = target === "Default" ? "input" : "select";
            const theForm = this.getTheForm();
            const equip = {};
            const allFields = theForm.querySelectorAll(type + "[name^='Location" + target + "']");
            for (const cur of allFields) {
                const [slotName, itemId, itemName] = this.#getInformationFromField(cur);
                if (!itemName || (ignoreVGs && _.WoDItemDb.isVGName(itemName))) continue;

                const isMultipleSlot = this.isMultiSlot(slotName);
                const item = {
                    id: itemId,
                    name: itemName,
                }
                if (isMultipleSlot) {
                    const equipSlot = equip[slotName] || (equip[slotName] = []);
                    equipSlot.push(item);
                } else {
                    equip[slotName] = item;
                }
            }
            //console.log("getCurrentEquipWithFullInformation ", ignoreVGs, target, equip, allFields.length);
            return equip;
        }

        /**
         * Can be input (server state) or select field (ui state)
         */
        static #getInformationFromField(field) {
            let slotName;
            let itemName;
            let itemId;

            const patternString = new RegExp("^Location\\w*\\[go_(\\w*)\]\\[(\\d*)\\].*");
            let slotMatch = field.name.match(patternString);
            slotName = slotMatch[1];

            if (field.tagName.toLowerCase() === "select") { // current UI selection
                const option = field.options[field.selectedIndex];
                itemName = FormHelper.option_getItemName(option);
                itemId = Number(field.value) || -Number(field.options[0].value);
            } else { // input (Saved on server)
                itemId = Number(field.value);
                if (itemId > 0) itemName = field.getAttribute("_name");
            }
            return [slotName, itemId, itemName];
        }

        /**
         * @param separatedVgMode statt alles in einem Objekt zu liefern, werden bei dieser Option die VGs separiert übergeben
         */
        static #getEquipCfgIds(target, separatedVgMode) {
            const type = target === "Default" ? "input" : "select";
            const theForm = document.getElementsByName("the_form")[0];
            const equip = {};
            const allFields = theForm.querySelectorAll(type + "[name^='Location" + target + "']"); // Select or Input-Fields
            const vgs = [];
            for (const cur of allFields) {
                const [slotName, itemId, itemName] = this.#getInformationFromField(cur);
                if (separatedVgMode) {
                    if (_.WoDItemDb.isVGName(itemName)) {
                        vgs.push(itemName);
                        continue;
                    }
                }
                const isMultipleSlot = this.isMultiSlot(slotName);
                if (isMultipleSlot) {
                    const equipSlot = equip[slotName] || (equip[slotName] = []);
                    if (itemId > 0) equipSlot.push(itemId);
                } else if (itemId > 0) {
                    equip[slotName] = itemId;
                }
            }
            for (const cur of ["tasche", "ring", "orden"]) {
                const list = equip[cur];
                if (list) list.sort();
            }
            if (separatedVgMode === 1) { // nur die Base-Distinct-Namen liefern
                const vgResult = {};
                for (const cur of vgs) {
                    vgResult[_.WoDItemDb.getItemVGBaseName(cur)] = 1;
                }
                return [equip, Object.keys(vgResult).sort()];
            }
            return equip;
        }

        static selectField_getSelectedItemName(selectField) {
            return this.option_getItemName(selectField.options[selectField.selectedIndex]);
        }

        static option_getItemName(option) {
            const childNodes = option.childNodes;
            if (childNodes.length <= 0) return "";
            return option.childNodes[0].textContent;
        }

        static selectField_getSelectedValue(selectField) {
            const value = Number(selectField.value);
            if (value === 0) return -Number(selectField.options[0].value);
            if (value < 0) return;
            return value;
        }

        static selectField_getOriginalSlotIdx(selectField) {
            return selectField.name.match(/^LocationEquip\[go_(\w*)\]\[(\d*)\].*/)[2];
        }

        static _allSlotNameCache;
        static _allSlotsCache;
        static _allSlotCountsCache;

        /**
         * Liefert den letzten Index eines jeden Slots. -1 wenn nicht vorhanden.
         * {
         *     "tasche": 2,
         * }
         */
        static getAllSlotCounts() {
            if (this._allSlotCountsCache) return this._allSlotCountsCache;
            this.#generateSlotCache();
            return this._allSlotCountsCache;
        }

        static getAllSlotCountsOnlyMultislots() {
            const allSlots = this.getAllSlotCounts();
            return {
                "tasche": allSlots["tasche"] || 0,
                "ring": allSlots["ring"] || 0,
                "orden": allSlots["orden"] || 0
            };
        }

        /**
         * Liefert auch "tasche", wenn sie nicht vorhanden ist. Alle möglichen Slotnames in einem Array.
         * Achtung: auch andere Slots können mal komplett nicht vorhanden sein, wenn sich keine ausrüstbaren Gegenstände im Lager befinden
         */
        static getAllSlotNames() {
            if (this._allSlotNameCache) return this._allSlotNameCache;
            this.#generateSlotCache();
            return this._allSlotNameCache;
        }

        /**
         * @returns Array of [slotName, slotIdx]
         */
        static getAllExistingSlots() {
            if (this._allSlotsCache) return this._allSlotsCache;
            this.#generateSlotCache();
            return this._allSlotsCache;
        }

        static #generateSlotCache() {
            const allFields = this.getTheForm().querySelectorAll("input[name^='LocationDefault']");
            const result = [];
            const result2 = {"tasche": 1}; // tasche kann auch mal komplett nicht vorhanden sein
            const result3 = {"tasche": 0};
            for (const cur of allFields) {
                const slotMatch = cur.name.match(/^LocationDefault\[go_(\w*)\]\[(\d*)\].*/);
                const slotName = slotMatch[1];
                const slotIdx = Number(slotMatch[2]);
                result.push([slotName, slotIdx]);
                result2[slotName] = 1;
                result3[slotName] = slotIdx + 1;
            }
            this._allSlotsCache = result;
            this._allSlotNameCache = Object.keys(result2);
            this._allSlotCountsCache = result3;
        }

        static fieldChanged(slotName, selectInput) {
            this.#sortInOrder(slotName);
            selectInput.parentElement.style.boxShadow = "0px 0px 4px 4px rgba(0, 255, 0, 0.5)";
            setTimeout(function () {
                selectInput.parentElement.style.boxShadow = "";
            }, 1200);
        }

        static sortInOrderInitial() {
            this.#sortInOrder();
        }

        /**
         * slotName = "ring" oder "tasche"
         */
        static #sortInOrder(slotName) {
            if (!slotName) {
                this.sortInOrder2(this.#getTrWrapper("tasche"));
                this.sortInOrder2(this.#getTrWrapper("ring"));
                this.sortInOrder2(this.#getTrWrapper("orden"));
            } else if (this.isMultiSlot(slotName)) {
                this.sortInOrder2(this.#getTrWrapper(slotName));
            }
        }

        static #getTrWrapper(slotName) {
            const selectField = this.getSelectField(slotName, 0);
            if (!selectField) return;
            return selectField.parentElement.parentElement.parentElement; // das Element, wo die TRs drin sind
        }

        static sortInOrder2(trWrapper) {
            if (!trWrapper) return; // tasche existiert evtl. nicht
            const tableTRs = [];
            for (const tr of trWrapper.children) {
                const selectField = tr.querySelector("select[name^='LocationEquip']");
                if (!selectField) continue;
                const slotIdx = Number(this.selectField_getOriginalSlotIdx(selectField));
                let selectedName = FormHelper.selectField_getSelectedItemName(selectField);
                const itemId = FormHelper.selectField_getSelectedValue(selectField);
                let sortGroup;
                let colorCode;
                if (selectedName === "") { // 0 ist ganz unten
                    sortGroup = 0;
                    colorCode = "rgba(0,0,0,0.6)";
                } else {
                    // evtl. ist hier die explizite Sortierung für Veredelungen nicht notwendig
                    const [curVgBaseName, amount, max] = _.WoDItemDb.getItemVGInfos(selectedName);
                    if (curVgBaseName) {
                        sortGroup = 1;
                        selectedName = curVgBaseName;
                        colorCode = "rgba(155,155,155,0.6)";
                    } else {
                        sortGroup = 2;
                    }
                }
                if (EquipConfig.isLocked(itemId)) {
                    sortGroup = 10; // ganz oben
                }
                tableTRs.push([tr, sortGroup, selectedName, colorCode, slotIdx]);
            }
            tableTRs.sort((a, b) => {
                if (a[1] !== b[1]) return b[1] - a[1];
                let result = a[2].localeCompare(b[2]);
                if (result !== 0) return result;
                if (a[4] !== b[4]) return a[4] - b[4];
                return 0;
            })
            let i = 1;
            for (const trEntry of tableTRs) {
                const tr = trEntry[0];
                if (trEntry[3]) tr.style.backgroundColor = trEntry[3];
                tr.children[0].innerHTML = tr.children[0].innerHTML.replace(/#\d+/, "#" + i);
                _.UI.insertAtIndex(trWrapper, tr, i);
                if (_.Environment.isTest()) {
                    tr.children[0].title = "Orig-Index: " + FormHelper.selectField_getOriginalSlotIdx(tr.querySelector("select"));
                }
                i++;
            }
        }

        static _allVGItemStats = {};

        /**
         * Gruppiert nach BaseName und liefert Statistiken dazu.
         * slotName -> vgBaseNameWithGems -> {
         *     min/max/sum/stackCount/stackSize/stacks
         * }
         */
        static getSelectableVGStatistics(slotName) {
            if (this._allVGItemStats[slotName]) return this._allVGItemStats[slotName];
            const select = this.getSelectField(slotName, 0);
            if (!select) return;
            const result = this._allVGItemStats[slotName] = {};

            const addEntry = function (itemId, itemName) {
                let [vgBaseName, amount, max] = _.WoDItemDb.getItemVGInfos(itemName);
                if (!vgBaseName) return;
                const gems = GemHandler.getGemsFor(itemId);
                const vgBaseNameWithGems = GemHandler.getBaseNameWithGems(vgBaseName, gems);
                const vgBaseDef = result[vgBaseNameWithGems] || (result[vgBaseNameWithGems] = {
                    min: 1000, // min available
                    max: 0, // max available
                    sum: 0,
                    stackCount: 0,
                    stackSize: Number(max),
                    stacks: {},
                });
                amount = Number(amount);
                vgBaseDef.min = Math.min(vgBaseDef.min, amount);
                vgBaseDef.max = Math.max(vgBaseDef.max, amount);
                vgBaseDef.sum = (vgBaseDef.sum) + amount;
                vgBaseDef.stackCount++;
                const itemIds = vgBaseDef.stacks[amount] || (vgBaseDef.stacks[amount] = []);
                itemIds.push(itemId);
            }

            let selectedId;
            for (const [idx, option] of Object.entries(select.options)) {
                if (Number(idx) === 0) {
                    selectedId = -Number(option.value);
                } else {
                    let curId;
                    if (Number(option.value) === 0) {
                        curId = selectedId;
                    } else {
                        curId = Number(option.value);
                    }
                    addEntry(curId, option.text);
                }
            }

            // Die bereits ausgewählten Items sind nicht in der Option enthalten (idx=0 auslassen, da wir dort bereits die Options ausgelesen haben)
            for (let idx = 1, l = this.getAllSlotCounts()[slotName]; idx < l; idx++) {
                const [itemId, itemText] = this.getEquipUI_Slot(slotName, idx);
                if (itemText) addEntry(itemId, itemText);
            }

            return this._allVGItemStats[slotName];
        }


    }

    /**
     * Funktionen die sich auf das Loadout beziehen.
     */
    class Loadout {
        static isItemInLoadout(loadout, slotName, itemId) {
            itemId = Number(itemId);
            if (FormHelper.isMultiSlot(slotName)) {
                const slot = loadout.equip[slotName];
                if (slot) {
                    for (const curItem of slot) {
                        if (curItem.id === itemId) return true;
                    }
                }
            } else {
                const item = loadout.equip[slotName];
                return item && item.id === itemId;
            }
            return false;
        }
    }

    /**
     * Für das Anwenden eines Loadouts
     */
    class Loadouter {

        /**
         * Genau dies Equip anlegen und nichts anderes. Und an den Server senden.
         * Um exakt zu funktionieren, muss die Seite aktuell sein, da man auch explizit Gegenstände ablegen muss.
         */
        static applyLoadout(loadout) {
            const applyForm = this.#getEquipAndCreateApplyForm(loadout);
            document.body.append(applyForm);
            applyForm.submit();
        }

        /**
         * Spezial: Reset-Item: Wenn man es erneut hinzufügt gibt es eine Meldung
         * Spezial: Locked-Item
         */
        static #getEquipAndCreateApplyForm(loadout) {
            const loadoutItems = this.#getWantedEquip(loadout);
            this.#addWantedVGs(loadoutItems, loadout);
            const serverEquip = FormHelper.getEquipServer_All_WithFullInformation(false);

            const adds = [];
            const removes = [];

            function addEntry(slotName, itemId, itemName) {
                const entry = [slotName, itemId, itemName];
                if (itemId < 0) {
                    if (!EquipConfig.isLocked(-itemId) && !itemName.startsWith("!!")) {
                        removes.push(entry);
                    }
                } else {
                    if (FormHelper.isMultiSlot(slotName) || !EquipConfig.getLockedSlotCount(slotName)) {
                        adds.push(entry);
                    }
                }
            }

            function getId(itemDef) {
                if (typeof itemDef === "number") return itemDef;
                return itemDef.id;
            }

            const getServerEquipArray = function (serverSlotEquip) {
                if (serverSlotEquip && !Array.isArray(serverSlotEquip)) serverSlotEquip = [serverSlotEquip];
                return serverSlotEquip;
            }

            for (const slotName of FormHelper.getAllSlotNames()) {
                if (!EquipConfig.useSlotWithinApplyEquip(slotName)) continue;
                // Was soll angelegt werden?
                const wantedEquipIds = loadoutItems[slotName] || [];
                for (const cur of wantedEquipIds) {
                    const itemId = getId(cur);
                    if (false) {
                        if (!EquipConfig.isResetItem(cur.name)) { // wenn Reset-Items auf einen SingleSlot geadded werden gibt es eine Fehlermeldung
                            addEntry(slotName, itemId, cur.name); // immer eine vollständige Liste liefern, um auch Prioritäten sicherzustellen..
                        }
                    } else {
                        // nur Hinzufügen, wenn nicht schon angelegt
                        const serverEquipSlotArray = getServerEquipArray(serverEquip[slotName]);
                        if (!serverEquipSlotArray || !serverEquipSlotArray.find(a => a.id === itemId)) {
                            addEntry(slotName, itemId, cur.name);
                        }
                    }
                }
                // Was soll abgelegt werden?
                const serverEquipSlotArray = getServerEquipArray(serverEquip[slotName]);
                if (serverEquipSlotArray) { // tasche kann auch mal komplett nicht vorhanden sein
                    for (const item of serverEquipSlotArray) {
                        // Kein Reset-Item, Nicht gelocked und nicht gewünscht
                        if (!EquipConfig.isResetItem(item.name) && !EquipConfig.isLocked(item.id) && !wantedEquipIds.find(a => a.id === item.id)) {
                            addEntry(slotName, -item.id, item.name);
                        }
                    }
                }
            }

            for (const [itemId, itemDef] of Object.entries(this.getRealLockedItems())) {
                const itemName = itemDef[1];
                if (!EquipConfig.isResetItem(itemName)) addEntry(itemDef[0], Number(itemId), itemName);
            }

            return this.#createApplyForm(adds, removes);
        }

        /**
         * Gibt alle Items (mit id und name) für alle Slots zurück:
         * {
         *     [slotName]: [
         *         item1, item2
         *     ]
         * }
         */
        static #getWantedEquip(loadout) {
            const loadoutItems = {}; // slotName -> Array of items

            for (const [slotName, items] of Object.entries(loadout.equip)) {
                if (!EquipConfig.useSlotWithinApplyEquip(slotName)) continue;
                const slotList = loadoutItems[slotName] = [];
                if (Array.isArray(items)) {
                    for (const item of items) {
                        slotList.push(item);
                    }
                } else {
                    slotList.push(items);
                }
            }

            return loadoutItems;
        }

        static #addWantedVGs(loadoutItems, loadout) {
            const additionalUsedSlots = this.getLockedSlotsCount(loadout);
            const vgs = VGKonfig.getDynamicVGs(loadout.vgs, additionalUsedSlots, true);
            const lockedItems = EquipConfig.getLockedItems();
            if (DEBUG) console.log("APPLY_EQUIP", loadout, additionalUsedSlots, lockedItems);

            for (const [slotName, items] of Object.entries(vgs)) {
                if (!EquipConfig.useSlotWithinApplyEquip(slotName)) continue;
                const slotList = loadoutItems[slotName] || (loadoutItems[slotName] = []);
                if (Array.isArray(items)) {
                    for (const item of items) {
                        slotList.push(item);
                    }
                } else {
                    slotList.push(items);
                }
            }
        }

        /**
         * Tragebeschränkungen scheinen Schritt für Schritt auf dem Server verarbeitet zu werden. Z.B. erste Ablegen und dann Anlegen ist da besser.
         * Andere Tragebeschränkungen z.B. benötigte Eigenschaften/Fähigkeiten werden wohl nicht zwischen gerechnet.
         * adds/remove: Array of [slotName, itemId, itemName]
         */
        static #createApplyForm(adds, removes) {
            const theForm = document.getElementsByName("the_form")[0];
            const newForm = document.createElement("form");
            newForm.style.display = "none";
            newForm.method = theForm.method;
            newForm.action = theForm.action;
            newForm.acceptCharset = theForm.acceptCharset;

            function addFormValue(key, value) {
                const newValue = document.createElement("input");
                newValue.type = "hidden";
                newValue.name = key;
                newValue.value = value;
                newForm.append(newValue);
            }

            addFormValue("ok", "Änderungen durchführen"); // wird benötigt

            for (const cur of theForm.querySelectorAll("input[type='hidden']")) {
                if (cur.name.startsWith("Location")) continue;
                addFormValue(cur.name, cur.value);
            }

            /**
             * Adds nochmal editieren, Sortierung und wichtige Items nochmal am Ende anfügen
             * Prio 3: Reset-Items
             * Prio 2: Locked Items
             * Prio 1: Items für Sloterweiterung
             * Prio 0: Rest
             */
            if (true) {
                const getPrio = function (a) {
                    const slotName = a[0];
                    const name = a[2];
                    if (name.startsWith("!!")) return 3;
                    const itemId = a[1];
                    if (EquipConfig.isLocked(itemId)) return 2;
                    if (name === "Trägertasche") return 1;
                    return 0;
                }
                adds.sort((a, b) => {
                    return getPrio(b) - getPrio(a);
                })
                const wirklichWichtig = [];
                for (const cur of adds) {
                    if (getPrio(cur)) {
                        wirklichWichtig.push(cur);
                    }
                }
                wirklichWichtig.sort((a, b) => {
                    return getPrio(a) - getPrio(b);
                })
                adds.push(...wirklichWichtig);
                // Tasche als letztes
                const slotSort = function (a) {
                    return a[0] === "tasche" ? 1 : 0;
                }
                adds.sort((a, b) => {
                    return slotSort(a) - slotSort(b);
                })
            }

            /**
             * Indizierung: Erst alles entfernen, dann alles hinzufügen. Verhindert die häufigste Meldung aufgrunde von Tragelimits.
             * Dafür kann es eher mal passieren, dass gewisse Anforderungen nicht erfüllt sind.
             * Schultern sollten generell nicht entfernt werden, sofern ein Ersatz konfiguriert ist.
             */
            const reindex = {};
            const getNextIndex = function (slotName) {
                let result = reindex[slotName];
                if (result === undefined) {
                    return reindex[slotName] = 0;
                }
                return reindex[slotName] = (reindex[slotName] + 1);
            }
            for (const cur of removes) {
                addFormValue("LocationEquip[go_" + cur[0] + "][" + getNextIndex(cur[0]) + "]", cur[1]);
            }
            for (const cur of adds) {
                addFormValue("LocationEquip[go_" + cur[0] + "][" + getNextIndex(cur[0]) + "]", cur[1]);
            }

            if (DEBUG) console.log("SUBMIT", removes, adds);
            return newForm;
        }

        /**
         * Gibt die reale Liste zurück, welche Items in Bezug aur den Serverstatus gelocked sind.
         */
        static getRealLockedItems() {
            const lockedItems = EquipConfig.getLockedItems();
            const initialEquipped = FormHelper.getEquipServer_All_WithFullInformation(true);
            const realLockedItems = {};

            const addIfExists = function (item) {
                const slotName = lockedItems[item.id];
                if (slotName) {
                    realLockedItems[item.id] = [slotName, item.name];
                }
            }

            for (const value of Object.values(initialEquipped)) {
                if (Array.isArray(value)) {
                    for (const listValue of value) {
                        addIfExists(listValue);
                    }
                } else {
                    addIfExists(value);
                }
            }
            return realLockedItems;
        }

        /**
         * Gibt auf das Loadout bezogen zurück wie viele Slots durch gelockte Items verbraucht werden.
         */
        static getLockedSlotsCount(loadout) {
            const groupedLockedItems = {};
            for (const [itemId, itemDef] of Object.entries(this.getRealLockedItems())) {
                const slotName = itemDef[0];
                (groupedLockedItems[slotName] || (groupedLockedItems[slotName] = [])).push(itemId);
            }
            const result = {};
            for (const [slotName, itemIdList] of Object.entries(groupedLockedItems)) {
                for (const itemId of itemIdList) {
                    // locked but not in loadout
                    if (!Loadout.isItemInLoadout(loadout, slotName, itemId)) {
                        result[slotName] = (result[slotName] || (result[slotName] = 0)) + 1;
                    }
                }
            }
            if (DEBUG) console.log("getLockedSlotsCount", groupedLockedItems, result);
            return result;
        }
    }

    class MySettings {
        static SETTING = {
            BUTTONS_ALWAYS_VISIBLE: "buttonsAlwaysVisible",
        }
        static #settingsDef = {
            modName: Mod.modname,
            defaultSettings: {
                [this.SETTING.BUTTONS_ALWAYS_VISIBLE]: false,
            },
        }

        static #settingsHandler;

        static async get() {
            return this.#settingsHandler;
        }

        static async getFresh() {
            return this.#settingsHandler = await _.Settings.getHandler(this.#settingsDef);
        }

        static isButtonsImmerSichtbar() {
            return this.#settingsHandler.get(this.SETTING.BUTTONS_ALWAYS_VISIBLE);
        }

    }

    class MyStorage {

        static async initMyStorage(indexedDb) {
            this.indexedDb = indexedDb;
            await this.initThisStorage(this.indexedDb);
        }

        static async initThisStorage(indexedDb) {
            this.equipHero = indexedDb.createObjectStorage("equipHero", "id");
            this.equipLoadout = indexedDb.createObjectStorage("equipLoadout", "id");
        }

    }

    Mod.startMod();
})();
