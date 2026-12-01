# encoding: utf-8

require "minitest/autorun"
require_relative "../scripts/build-data"

class BuildDataTest < Minitest::Test
  EXPECTED_FIELDS = %w[
    make
    model
    year_min
    year_max
    battery_net_kwh
    wltp_range_km
    wltp_consumption_kwh_100km
    dc_max_kw
    ac_max_kw
    is_800v
    body_style
    drivetrain
    power_kw
    heat_pump
  ].freeze

  def vehicle(overrides = {})
    base = {
      "make" => { "name" => "Audi" },
      "model" => { "name" => "A6 e-tron" },
      "year" => 2025,
      "variant" => { "name" => "Sportback" },
      "trim" => { "name" => "Base" },
      "markets" => ["DE"],
      "vehicle_type" => "passenger_car",
      "body" => { "style" => "sedan" },
      "powertrain" => {
        "drivetrain" => "rwd",
        "system_power_kw" => 350.0,
      },
      "battery" => {
        "pack_capacity_kwh_net" => 94.9,
        "heat_pump" => true,
      },
      "charging" => {
        "ac" => { "max_power_kw" => 11.0 },
        "dc" => {
          "max_power_kw" => 270.0,
          "architecture_voltage_class" => "800v",
        },
      },
      "range" => {
        "rated" => [{ "cycle" => "wltp", "range_km" => 700.0 }],
      },
    }
    base.merge(overrides)
  end

  def test_builds_single_fahrzeugvariante_with_extended_14_field_schema
    openev = {
      "generated_at" => "2026-04-01T12:00:00Z",
      "vehicles" => [vehicle],
    }

    result = EvDataPipeline.build(openev, built_at: Time.utc(2026, 4, 2, 10, 0, 0))
    dataset = result[:dataset]

    assert_equal EXPECTED_FIELDS, dataset[:fields]
    assert_equal "2026-04-01", dataset[:updated]
    assert_equal "2026-04-02T10:00:00Z", dataset[:built_at]
    assert_equal 0, dataset[:own_entries]
    assert_equal 1, dataset[:data].size

    expected_row = [
      "Audi",
      "A6 e-tron Sportback",
      2025,
      2025,
      94.9,
      700,
      13.6,
      270,
      11.0,
      true,
      "Limousine",
      "RWD",
      350,
      true,
    ]
    assert_equal expected_row, dataset[:data].first
    assert_empty result[:warnings]
  end

  def test_normalizes_body_styles_into_german_categories_with_vehicle_type_fallback
    cases = [
      ["suv", "suv", "SUV / Crossover"],
      ["crossover", "suv", "SUV / Crossover"],
      ["suv_coupe", "suv", "SUV / Crossover"],
      ["mini_suv", "suv", "SUV / Crossover"],
      ["sedan", "passenger_car", "Limousine"],
      ["fastback", "passenger_car", "Limousine"],
      ["hatchback", "passenger_car", "Kompakt / Kleinwagen"],
      ["shooting_brake", "passenger_car", "Kombi"],
      ["wagon", "passenger_car", "Kombi"],
      ["estate", "passenger_car", "Kombi"],
      ["van", "van", "Van / Bus"],
      ["mpv", "van", "Van / Bus"],
      ["minivan", "van", "Van / Bus"],
      ["coupe", "passenger_car", "Coupé / Cabrio"],
      ["convertible", "passenger_car", "Coupé / Cabrio"],
      ["quadricycle", "other", "Sonstige"],
      ["pickup", "other", "Sonstige"],
      [nil, "suv", "SUV / Crossover"],
      [nil, "van", "Van / Bus"],
      [nil, "passenger_car", "Sonstige"],
    ]

    vehicles = cases.each_with_index.map do |(style, vtype, _expected), idx|
      vehicle(
        "model" => { "name" => format("Model %02d", idx) },
        "variant" => nil,
        "body" => style ? { "style" => style } : {},
        "vehicle_type" => vtype,
      )
    end

    rows = EvDataPipeline.build({ "vehicles" => vehicles })[:dataset][:data]
    actual = rows.map { |r| [r[1], r[10]] }
    expected = cases.each_with_index.map { |(_, _, cat), idx| [format("Model %02d", idx), cat] }

    assert_equal expected, actual
  end

  def test_normalizes_drivetrain_800v_heat_pump_and_missing_optional_fields
    vehicles = [
      vehicle(
        "model" => { "name" => "Alpha" },
        "variant" => nil,
        "powertrain" => { "drivetrain" => "fwd", "system_power_kw" => 150.4 },
        "battery" => { "pack_capacity_kwh_net" => 60.0, "heat_pump" => false, "pack_voltage_nominal_v" => 800.0 },
        "charging" => { "ac" => { "max_power_kw" => 7.4 }, "dc" => { "max_power_kw" => 135.6 } },
        "range" => { "rated" => [{ "cycle" => "wltp", "range_km" => 420 }] },
      ),
      vehicle(
        "model" => { "name" => "Beta" },
        "variant" => nil,
        "powertrain" => { "drivetrain" => "4wd", "system_power_kw" => 0 },
        "battery" => { "pack_capacity_kwh_net" => 70.0 },
        "charging" => { "ac" => { "max_power_kw" => 0 }, "dc" => nil },
        "range" => { "rated" => [{ "cycle" => "wltp", "range_km" => 450 }] },
      ),
      vehicle(
        "model" => { "name" => "Gamma" },
        "variant" => nil,
        "powertrain" => { "drivetrain" => "unknown", "system_power_kw" => nil },
        "battery" => { "pack_capacity_kwh_net" => 50.0, "heat_pump" => nil },
        "charging" => { "dc" => { "architecture_voltage_class" => "400v" } },
        "range" => { "rated" => [{ "cycle" => "wltp", "range_km" => 350 }] },
      ),
    ]

    rows = EvDataPipeline.build({ "vehicles" => vehicles })[:dataset][:data]

    # Alpha: dc=136, ac=7.4, is_800v=true (from pack_voltage_nominal_v), drivetrain=FWD, power=150, heat_pump=false
    assert_equal [136, 7.4, true, "Limousine", "FWD", 150, false], rows[0][7..13]
    # Beta: dc=nil, ac=nil, is_800v=false, drivetrain=AWD (from 4wd), power=nil, heat_pump=nil
    assert_equal [nil, nil, false, "Limousine", "AWD", nil, nil], rows[1][7..13]
    # Gamma: dc=nil, ac=nil, is_800v=false, drivetrain=nil (unknown), power=nil, heat_pump=nil
    assert_equal [nil, nil, false, "Limousine", nil, nil, nil], rows[2][7..13]
  end

  def test_filters_non_de_phev_missing_wltp_implausible_and_cleans_model_labels
    vehicles = [
      # Valid DE vehicle with redundant variant/trim labels
      vehicle(
        "make" => { "name" => "Volkswagen" },
        "model" => { "name" => "ID.3" },
        "variant" => { "name" => "PRO S" },
        "trim" => { "name" => "PRO" }, # substring of variant -> dropped
      ),
      # Non-DE market -> excluded
      vehicle("model" => { "name" => "US Only" }, "markets" => ["US"]),
      # Missing WLTP -> excluded
      vehicle("model" => { "name" => "EPA Only" }, "range" => { "rated" => [{ "cycle" => "epa", "range_km" => 400 }] }),
      # PHEV -> excluded
      vehicle("model" => { "name" => "Outlander PHEV" }, "variant" => nil),
      # Hybrid -> excluded
      vehicle("model" => { "name" => "Prius Hybrid" }, "variant" => nil),
      # Implausible small battery (< 15 kWh) -> excluded
      vehicle(
        "model" => { "name" => "Micro Car" },
        "battery" => { "pack_capacity_kwh_net" => 12.0 },
        "range" => { "rated" => [{ "cycle" => "wltp", "range_km" => 100 }] },
      ),
      # Implausible consumption (> 30 kWh/100 km) -> excluded
      vehicle(
        "model" => { "name" => "Tank EV" },
        "battery" => { "pack_capacity_kwh_net" => 100.0 },
        "range" => { "rated" => [{ "cycle" => "wltp", "range_km" => 250 }] },
      ),
      # Implausible low consumption (< 9 kWh/100 km) -> excluded
      vehicle(
        "model" => { "name" => "Perpetuum EV" },
        "battery" => { "pack_capacity_kwh_net" => 40.0 },
        "range" => { "rated" => [{ "cycle" => "wltp", "range_km" => 600 }] },
      ),
    ]

    rows = EvDataPipeline.build({ "vehicles" => vehicles })[:dataset][:data]

    assert_equal 1, rows.size
    assert_equal ["Volkswagen", "ID.3 PRO S"], rows.first[0..1]
  end

  def test_collapses_identical_specs_across_model_years_and_merges_missing_optional_fields
    vehicles = [
      # 2023 has missing heat_pump, older dc_max_kw, missing body_style, is_800v=false
      vehicle(
        "make" => { "name" => "BMW" },
        "model" => { "name" => "i4" },
        "variant" => { "name" => "eDrive40" },
        "year" => 2023,
        "body" => {},
        "vehicle_type" => "passenger_car",
        "powertrain" => { "drivetrain" => "rwd", "system_power_kw" => 250 },
        "battery" => { "pack_capacity_kwh_net" => 81.3, "heat_pump" => nil },
        "charging" => { "ac" => { "max_power_kw" => 11.0 }, "dc" => { "max_power_kw" => 200, "architecture_voltage_class" => "400v" } },
        "range" => { "rated" => [{ "cycle" => "wltp", "range_km" => 590 }] },
      ),
      # 2024 has identical core specs, adds heat_pump=true, body_style=coupe, dc=207, but missing ac_max_kw
      vehicle(
        "make" => { "name" => "BMW" },
        "model" => { "name" => "i4" },
        "variant" => { "name" => "eDrive40" },
        "year" => 2024,
        "body" => { "style" => "coupe" },
        "powertrain" => { "drivetrain" => "rwd", "system_power_kw" => 250 },
        "battery" => { "pack_capacity_kwh_net" => 81.3, "heat_pump" => true },
        "charging" => { "ac" => nil, "dc" => { "max_power_kw" => 207, "architecture_voltage_class" => "400v" } },
        "range" => { "rated" => [{ "cycle" => "wltp", "range_km" => 590 }] },
      ),
      # 2025 has changed WLTP range (598 km) -> MUST stay a separate Fahrzeugvariante
      vehicle(
        "make" => { "name" => "BMW" },
        "model" => { "name" => "i4" },
        "variant" => { "name" => "eDrive40" },
        "year" => 2025,
        "body" => { "style" => "coupe" },
        "powertrain" => { "drivetrain" => "rwd", "system_power_kw" => 250 },
        "battery" => { "pack_capacity_kwh_net" => 81.3, "heat_pump" => true },
        "charging" => { "ac" => { "max_power_kw" => 11.0 }, "dc" => { "max_power_kw" => 207, "architecture_voltage_class" => "400v" } },
        "range" => { "rated" => [{ "cycle" => "wltp", "range_km" => 598 }] },
      ),
    ]

    result = EvDataPipeline.build({ "vehicles" => vehicles })
    rows = result[:dataset][:data]

    assert_equal 3, result[:stats][:openev_raw]
    assert_equal 2, result[:stats][:variants]
    assert_equal 2, rows.size

    # Sorted newest year_max first: 2025-2025, then 2023-2024
    assert_equal ["BMW", "i4 eDrive40", 2025, 2025, 81.3, 598, 13.6, 207, 11.0, false, "Coupé / Cabrio", "RWD", 250, true], rows[0]
    assert_equal ["BMW", "i4 eDrive40", 2023, 2024, 81.3, 590, 13.8, 207, 11.0, false, "Coupé / Cabrio", "RWD", 250, true], rows[1]
  end

  def test_applies_korrektur_and_entfernen_before_collapsing_and_adds_neu_entries
    vehicles = [
      vehicle(
        "make" => { "name" => "Tesla" },
        "model" => { "name" => "Model Y" },
        "variant" => { "name" => "Long Range AWD" },
        "year" => 2024,
        "body" => { "style" => "suv" },
        "powertrain" => { "drivetrain" => "awd", "system_power_kw" => 366 },
        "battery" => { "pack_capacity_kwh_net" => 79.0, "heat_pump" => true },
        "charging" => { "ac" => { "max_power_kw" => 11.0 }, "dc" => { "max_power_kw" => 250, "architecture_voltage_class" => "400v" } },
        "range" => { "rated" => [{ "cycle" => "wltp", "range_km" => 719 }] },
      ),
      vehicle(
        "make" => { "name" => "Tesla" },
        "model" => { "name" => "Model Y" },
        "variant" => { "name" => "Long Range AWD" },
        "year" => 2025,
        "body" => { "style" => "suv" },
        "powertrain" => { "drivetrain" => "awd", "system_power_kw" => 366 },
        "battery" => { "pack_capacity_kwh_net" => 79.0, "heat_pump" => true },
        "charging" => { "ac" => { "max_power_kw" => 11.0 }, "dc" => { "max_power_kw" => 250, "architecture_voltage_class" => "400v" } },
        "range" => { "rated" => [{ "cycle" => "wltp", "range_km" => 719 }] },
      ),
      vehicle(
        "make" => { "name" => "Audi" },
        "model" => { "name" => "Q4 e-tron" },
        "variant" => { "name" => "40" },
        "year" => 2023,
        "body" => { "style" => "suv" },
        "battery" => { "pack_capacity_kwh_net" => 77.0, "heat_pump" => true },
        "range" => { "rated" => [{ "cycle" => "wltp", "range_km" => 520 }] },
      ),
      vehicle(
        "make" => { "name" => "Audi" },
        "model" => { "name" => "Q4 e-tron" },
        "variant" => { "name" => "40" },
        "year" => 2024,
        "body" => { "style" => "suv" },
        "battery" => { "pack_capacity_kwh_net" => 77.0, "heat_pump" => true },
        "range" => { "rated" => [{ "cycle" => "wltp", "range_km" => 520 }] },
      ),
    ]

    own_csv = <<~CSV
      aktion;marke;modell;jahr;akku_netto_kwh;wltp_reichweite_km;wltp_verbrauch_kwh_100km;quelle;abgerufen_am;notiz
      korrektur;Tesla;Model Y Long Range AWD;2025;;586;;https://example.test/my;2026-04-01;Korrigierter WLTP-Wert
      entfernen;Audi;Q4 e-tron 40;2024;;;;;;Veraltet
      neu;Kia;EV3 Long Range;2025;81,4;605;;https://example.test/ev3;2026-04-01;Herstellerangabe
      neu;Kia;EV3 Standard Range;2025;58,3;436;14,9;https://example.test/ev3;2026-04-01;Expliziter Verbrauch
    CSV

    result = EvDataPipeline.build({ "vehicles" => vehicles }, own_csv: own_csv)
    rows = result[:dataset][:data]

    assert_empty result[:warnings]
    assert_equal 2, result[:dataset][:own_entries]
    assert_equal 2, result[:stats][:neu]
    assert_equal 1, result[:stats][:korrektur]
    assert_equal 1, result[:stats][:entfernen]
    assert_equal 5, rows.size

    # Audi Q4 e-tron 40: 2024 removed -> only 2023 remains
    audi = rows.find { |r| r[0] == "Audi" }
    assert_equal [2023, 2023], audi[2..3]

    # Kia EV3 Long Range (auto consumption) & Standard Range (explicit consumption)
    ev3_lr = rows.find { |r| r[1] == "EV3 Long Range" }
    assert_equal ["Kia", "EV3 Long Range", 2025, 2025, 81.4, 605, 13.5, nil, nil, false, "Sonstige", nil, nil, nil], ev3_lr

    ev3_sr = rows.find { |r| r[1] == "EV3 Standard Range" }
    assert_equal ["Kia", "EV3 Standard Range", 2025, 2025, 58.3, 436, 14.9, nil, nil, false, "Sonstige", nil, nil, nil], ev3_sr

    # Tesla Model Y split into 2025 (586 km) and 2024 (719 km), both preserving OpenEV optional metadata
    teslas = rows.select { |r| r[0] == "Tesla" }
    assert_equal 2, teslas.size
    assert_equal ["Tesla", "Model Y Long Range AWD", 2025, 2025, 79.0, 586, 13.5, 250, 11.0, false, "SUV / Crossover", "AWD", 366, true], teslas[0]
    assert_equal ["Tesla", "Model Y Long Range AWD", 2024, 2024, 79.0, 719, 11.0, 250, 11.0, false, "SUV / Crossover", "AWD", 366, true], teslas[1]
  end

  def test_emits_warnings_for_invalid_own_csv_rows_while_applying_valid_ones
    vehicles = [
      vehicle(
        "make" => { "name" => "Audi" },
        "model" => { "name" => "A6 e-tron" },
        "variant" => { "name" => "Sportback" },
        "year" => 2025,
      ),
    ]

    own_csv = "\uFEFF" + <<~CSV
      aktion;marke;modell;jahr;akku_netto_kwh;wltp_reichweite_km;wltp_verbrauch_kwh_100km;quelle;abgerufen_am;notiz
      # Kommentarzeile wird ignoriert
      ;;;;;;;
      foobar;Kia;EV3;2025;58;430;;https://example.test;2026-04-01;Unbekannte Aktion
      neu;;Ohne Marke;2025;58;430;;https://example.test;2026-04-01;Fehlende Marke
      neu;Audi;A6 e-tron Sportback;2025;94,9;700;;https://example.test;2026-04-01;Existiert schon
      neu;Kia;EV3 Unvollstaendig;2025;58;;;https://example.test;2026-04-01;Reichweite fehlt
      korrektur;Unbekannt;Gibt Es Nicht;2025;60;400;;https://example.test;2026-04-01;Nicht vorhanden
      entfernen;Unbekannt;Gibt Es Nicht;2025;;;;;;Nicht vorhanden
      neu;Kia;EV3 Unplausibel;2025;10;200;;https://example.test;2026-04-01;Akku zu klein
      neu;Kia;EV3 Nullreichweite;2025;60;0;;https://example.test;2026-04-01;Reichweite 0
      neu;Kia;EV3 DefekteZahl;2025;abc;400;;https://example.test;2026-04-01;Ungueltige Zahl
      neu;Kia;EV3 Ohne Quelle;2025;58,3;436;;;2026-04-01;Gueltig aber ohne Quelle
    CSV

    result = EvDataPipeline.build({ "vehicles" => vehicles }, own_csv: own_csv)
    rows = result[:dataset][:data]
    warnings = result[:warnings]

    # Existing Audi + valid Kia EV3 Ohne Quelle remain
    assert_equal 2, rows.size
    assert_equal 1, result[:stats][:neu]
    assert_equal 0, result[:stats][:korrektur]
    assert_equal 0, result[:stats][:entfernen]

    assert warnings.any? { |w| w.include?("unbekannte aktion") }, "expected unknown action warning"
    assert warnings.any? { |w| w.include?("marke, modell und jahr sind Pflicht") }, "expected missing required fields warning"
    assert warnings.any? { |w| w.include?("Modell existiert bereits") }, "expected duplicate neu warning"
    assert warnings.any? { |w| w.include?("akku_netto_kwh und wltp_reichweite_km sind Pflicht") }, "expected missing specs warning"
    assert warnings.any? { |w| w.include?("kein passender Eintrag zum Korrigieren") }, "expected missing korrektur target warning"
    assert warnings.any? { |w| w.include?("kein passender Eintrag zum Entfernen") }, "expected missing entfernen target warning"
    assert warnings.any? { |w| w.include?("Werte unplausibel") }, "expected implausible values warning"
    assert warnings.any? { |w| w.include?("ungültige Zahl") }, "expected invalid number warning"
    assert warnings.any? { |w| w.include?("keine Quelle angegeben") }, "expected missing source warning"
  end

  def test_preserves_explicit_false_heat_pump_and_800v_when_merging_collapsed_years
    vehicles = [
      vehicle(
        "make" => { "name" => "Hyundai" },
        "model" => { "name" => "IONIQ 5" },
        "variant" => nil,
        "year" => 2023,
        "battery" => { "pack_capacity_kwh_net" => 72.6, "heat_pump" => false },
        "charging" => { "ac" => { "max_power_kw" => 11.0 }, "dc" => { "max_power_kw" => 220, "architecture_voltage_class" => "800v" } },
        "range" => { "rated" => [{ "cycle" => "wltp", "range_km" => 507 }] },
      ),
      vehicle(
        "make" => { "name" => "Hyundai" },
        "model" => { "name" => "IONIQ 5" },
        "variant" => nil,
        "year" => 2024,
        "battery" => { "pack_capacity_kwh_net" => 72.6, "heat_pump" => nil },
        "charging" => { "ac" => { "max_power_kw" => 11.0 }, "dc" => { "max_power_kw" => 220, "architecture_voltage_class" => nil } },
        "range" => { "rated" => [{ "cycle" => "wltp", "range_km" => 507 }] },
      ),
    ]

    rows = EvDataPipeline.build({ "vehicles" => vehicles })[:dataset][:data]

    assert_equal 1, rows.size
    assert_equal [2023, 2024], rows.first[2..3]
    assert_equal true, rows.first[9]   # is_800v merged from 2023
    assert_equal false, rows.first[13] # explicit false heat_pump preserved over nil
  end
end
