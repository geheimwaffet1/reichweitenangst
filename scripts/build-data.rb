# encoding: utf-8
#
# Erzeugt data/ev-models.json aus den OpenEV-Rohdaten und den eigenen Einträgen.
#
#   ruby scripts/build-data.rb            # nur zusammenführen
#   ruby scripts/build-data.rb --update   # vorher neueste OpenEV-Version laden
#
# Ausgabe-Zeile je Fahrzeugvariante:
#   [make, model, year_min, year_max, battery_net_kwh, wltp_range_km,
#    wltp_consumption_kwh_100km, dc_max_kw, ac_max_kw, is_800v,
#    body_style, drivetrain, power_kw, heat_pump]

require "csv"
require "json"
require "net/http"
require "uri"
require "time"

Encoding.default_external = Encoding::UTF_8
Encoding.default_internal = Encoding::UTF_8

module EvDataPipeline
  ROOT = File.expand_path("..", __dir__)
  OPENEV_FILE = File.join(ROOT, "data/quellen/openev.json")
  OWN_FILE = File.join(ROOT, "data/quellen/eigene.csv")
  OUT_FILE = File.join(ROOT, "data/ev-models.json")
  OPENEV_REPO = "open-ev-data/open-ev-data-dataset"

  FIELDS = %w[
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

  # Plausibilitätsgrenzen für reine Elektroautos
  MIN_BATTERY_KWH = 15
  CONSUMPTION_RANGE = (9..30)

  BODY_STYLE_MAP = {
    "suv" => "SUV / Crossover",
    "crossover" => "SUV / Crossover",
    "suv_coupe" => "SUV / Crossover",
    "mini_suv" => "SUV / Crossover",
    "sedan" => "Limousine",
    "fastback" => "Limousine",
    "saloon" => "Limousine",
    "liftback" => "Limousine",
    "hatchback" => "Kompakt / Kleinwagen",
    "compact" => "Kompakt / Kleinwagen",
    "supermini" => "Kompakt / Kleinwagen",
    "city_car" => "Kompakt / Kleinwagen",
    "wagon" => "Kombi",
    "estate" => "Kombi",
    "shooting_brake" => "Kombi",
    "touring" => "Kombi",
    "avant" => "Kombi",
    "van" => "Van / Bus",
    "mpv" => "Van / Bus",
    "minivan" => "Van / Bus",
    "bus" => "Van / Bus",
    "panel_van" => "Van / Bus",
    "passenger_van" => "Van / Bus",
    "coupe" => "Coupé / Cabrio",
    "convertible" => "Coupé / Cabrio",
    "roadster" => "Coupé / Cabrio",
    "cabrio" => "Coupé / Cabrio",
    "cabriolet" => "Coupé / Cabrio",
    "targa" => "Coupé / Cabrio",
  }.freeze

  VEHICLE_TYPE_FALLBACK = {
    "suv" => "SUV / Crossover",
    "van" => "Van / Bus",
  }.freeze

  DRIVETRAIN_MAP = {
    "fwd" => "FWD",
    "rwd" => "RWD",
    "awd" => "AWD",
    "4wd" => "AWD",
  }.freeze

  module_function

  def fetch(url, limit = 5)
    raise "Zu viele Weiterleitungen" if limit.zero?

    res = Net::HTTP.get_response(URI(url))
    case res
    when Net::HTTPRedirection then fetch(res["location"], limit - 1)
    when Net::HTTPSuccess then res.body
    else raise "#{url}: HTTP #{res.code}"
    end
  end

  def update_openev(openev_file: OPENEV_FILE)
    release = JSON.parse(fetch("https://api.github.com/repos/#{OPENEV_REPO}/releases/latest"))
    tag = release["tag_name"]
    asset = release["assets"].find { |a| a["name"] == "open-ev-data-#{tag}.json" }
    raise "Keine JSON-Datei in Release #{tag} gefunden" unless asset

    body = fetch(asset["browser_download_url"])
    JSON.parse(body.dup.force_encoding(Encoding::UTF_8)) # erst prüfen, dann die alte Datei ersetzen
    File.binwrite(openev_file, body)
    puts "OpenEV #{tag} geladen."
  end

  def consumption(battery, range)
    (battery / range * 100).round(1)
  end

  def plausible?(battery, cons)
    battery >= MIN_BATTERY_KWH && CONSUMPTION_RANGE.cover?(cons)
  end

  def normalize_body_style(style, vehicle_type = nil)
    raw = style.to_s.strip.downcase
    return BODY_STYLE_MAP.fetch(raw, "Sonstige") unless raw.empty?

    VEHICLE_TYPE_FALLBACK.fetch(vehicle_type.to_s.strip.downcase, "Sonstige")
  end

  def normalize_drivetrain(value)
    DRIVETRAIN_MAP[value.to_s.strip.downcase]
  end

  def detect_800v(vehicle)
    voltage_class = vehicle.dig("charging", "dc", "architecture_voltage_class").to_s.strip.downcase
    return true if voltage_class.to_i >= 700

    nominal = vehicle.dig("battery", "pack_voltage_nominal_v")
    !nominal.nil? && nominal.to_f >= 700
  end

  ACTIONS = %w[neu korrektur entfernen].freeze

  def build(openev_data, own_csv: nil, built_at: Time.now.utc)
    entries = extract_openev_entries(openev_data)
    openev_raw = entries.size
    warnings = []
    entries, own_stats = apply_own(entries, own_csv, warnings)

    rows = collapse_variants(entries)
    rows.sort_by! { |r| [r[0].downcase, r[1].downcase, -r[3], -r[2], -r[4], -r[5]] }

    stats = {
      openev_raw: openev_raw,
      variants: rows.size,
      neu: own_stats["neu"],
      korrektur: own_stats["korrektur"],
      entfernen: own_stats["entfernen"],
    }

    dataset = {
      source: "OpenEV Data (https://github.com/#{OPENEV_REPO}) + eigene Einträge",
      updated: openev_data["generated_at"].to_s[0, 10],
      built_at: built_at.utc.iso8601,
      own_entries: stats[:neu],
      license: "CDLA-Permissive-2.0",
      fields: FIELDS,
      data: rows,
    }

    { dataset: dataset, stats: stats, warnings: warnings }
  end

  def entry_key(make, model, year)
    [make.downcase, model.downcase, year.to_i]
  end

  def parse_number(value)
    return nil if value.nil? || value.strip.empty?

    Float(value.strip.tr(",", "."))
  end

  def apply_own(entries, own_csv, warnings)
    stats = Hash.new(0)
    return [entries, stats] if own_csv.nil? || own_csv.strip.empty?

    working = entries.map(&:dup)
    index = working.each_with_index.to_h { |e, i| [entry_key(e[:make], e[:model], e[:year]), i] }
    cleaned_csv = own_csv.sub(/\A\uFEFF/, "")

    CSV.parse(cleaned_csv, headers: true, col_sep: ";").each.with_index(2) do |row, line|
      action = row["aktion"].to_s.strip.downcase
      make = row["marke"].to_s.strip
      model = row["modell"].to_s.strip
      year = row["jahr"].to_i
      where = "eigene.csv Zeile #{line} (#{make} #{model} #{year})"
      next if action.empty? || action.start_with?("#")

      unless ACTIONS.include?(action)
        warnings << "#{where}: unbekannte aktion „#{action}“ (#{ACTIONS.join(', ')}) – übersprungen"
        next
      end
      if make.empty? || model.empty? || year.zero?
        warnings << "#{where}: marke, modell und jahr sind Pflicht – übersprungen"
        next
      end
      if row["quelle"].to_s.strip.empty? && action != "entfernen"
        warnings << "#{where}: keine Quelle angegeben"
      end

      begin
        battery = parse_number(row["akku_netto_kwh"])
        range = parse_number(row["wltp_reichweite_km"])
        cons = parse_number(row["wltp_verbrauch_kwh_100km"])
      rescue ArgumentError
        warnings << "#{where}: ungültige Zahl – übersprungen"
        next
      end
      k = entry_key(make, model, year)
      i = index[k]

      if action == "entfernen"
        unless i
          warnings << "#{where}: kein passender Eintrag zum Entfernen gefunden"
          next
        end
        working[i] = nil
        index.delete(k)
        stats[action] += 1
        next
      end

      if action == "neu"
        if i
          warnings << "#{where}: Modell existiert bereits – als korrektur eintragen; übersprungen"
          next
        end
        unless battery && range
          warnings << "#{where}: akku_netto_kwh und wltp_reichweite_km sind Pflicht – übersprungen"
          next
        end
        candidate = {
          make: make,
          model: model,
          year: year,
          battery_net_kwh: nil,
          wltp_range_km: nil,
          wltp_consumption_kwh_100km: nil,
          dc_max_kw: nil,
          ac_max_kw: nil,
          is_800v: false,
          body_style: "Sonstige",
          drivetrain: nil,
          power_kw: nil,
          heat_pump: nil,
        }
      else
        unless i
          warnings << "#{where}: kein passender Eintrag zum Korrigieren gefunden"
          next
        end
        candidate = working[i].dup
      end

      candidate[:battery_net_kwh] = battery.round(1) if battery
      candidate[:wltp_range_km] = range.round if range
      unless candidate[:wltp_range_km] && candidate[:wltp_range_km] > 0
        warnings << "#{where}: Werte unplausibel (#{candidate[:battery_net_kwh]} kWh, #{candidate[:wltp_range_km]} km) – übersprungen"
        next
      end
      candidate[:wltp_consumption_kwh_100km] =
        if cons
          cons.round(1)
        else
          consumption(candidate[:battery_net_kwh], candidate[:wltp_range_km].to_f)
        end

      unless plausible?(candidate[:battery_net_kwh], candidate[:wltp_consumption_kwh_100km])
        warnings << "#{where}: Werte unplausibel (#{candidate[:battery_net_kwh]} kWh, #{candidate[:wltp_consumption_kwh_100km]} kWh/100 km) – übersprungen"
        next
      end

      if i
        working[i] = candidate
      else
        working << candidate
        index[k] = working.size - 1
      end
      stats[action] += 1
    end

    [working.compact, stats]
  end

  def collapse_variants(entries)
    groups = entries.group_by do |e|
      [
        e[:make].downcase,
        e[:model].downcase,
        e[:battery_net_kwh],
        e[:wltp_range_km],
        e[:wltp_consumption_kwh_100km],
      ]
    end

    groups.values.map do |group|
      ordered = group.sort_by { |e| -e[:year] }
      primary = ordered.first
      years = ordered.map { |e| e[:year] }

      [
        primary[:make],
        primary[:model],
        years.min,
        years.max,
        primary[:battery_net_kwh],
        primary[:wltp_range_km],
        primary[:wltp_consumption_kwh_100km],
        ordered.filter_map { |e| e[:dc_max_kw] }.first,
        ordered.filter_map { |e| e[:ac_max_kw] }.first,
        ordered.any? { |e| e[:is_800v] },
        ordered.map { |e| e[:body_style] }.find { |s| s && s != "Sonstige" } || "Sonstige",
        ordered.filter_map { |e| e[:drivetrain] }.first,
        ordered.filter_map { |e| e[:power_kw] }.first,
        ordered.map { |e| e[:heat_pump] }.find { |v| !v.nil? },
      ]
    end
  end

  def extract_openev_entries(src)
    (src["vehicles"] || []).filter_map do |x|
      next unless (x["markets"] || []).include?("DE")

      battery = x.dig("battery", "pack_capacity_kwh_net").to_f
      wltp = (x.dig("range", "rated") || []).find { |r| r["cycle"] == "wltp" }
      next unless wltp && wltp["range_km"].to_f > 0

      range = wltp["range_km"].to_f
      cons = consumption(battery, range)
      next unless plausible?(battery, cons)

      model = x["model"]["name"].strip
      extras = [x.dig("variant", "name"), x.dig("trim", "name")].compact.map(&:strip)
      extras = extras.reject { |e| e.empty? || e.casecmp("base").zero? || model.downcase.include?(e.downcase) }
      extras = extras.uniq(&:downcase)
      extras = extras.reject { |e| extras.any? { |o| o != e && o.downcase.include?(e.downcase) } }
      label = ([model] + extras).join(" ")
      next if label =~ /phev|hybrid/i

      heat_pump = x.dig("battery", "heat_pump")
      heat_pump = nil unless heat_pump == true || heat_pump == false

      {
        make: x["make"]["name"].strip,
        model: label,
        year: x["year"].to_i,
        battery_net_kwh: battery.round(1),
        wltp_range_km: range.round,
        wltp_consumption_kwh_100km: cons,
        dc_max_kw: positive_int(x.dig("charging", "dc", "max_power_kw")),
        ac_max_kw: positive_float(x.dig("charging", "ac", "max_power_kw")),
        is_800v: detect_800v(x),
        body_style: normalize_body_style(x.dig("body", "style"), x["vehicle_type"]),
        drivetrain: normalize_drivetrain(x.dig("powertrain", "drivetrain")),
        power_kw: positive_int(x.dig("powertrain", "system_power_kw")),
        heat_pump: heat_pump,
      }
    end.uniq
  end

  def positive_int(value)
    return nil if value.nil?

    num = value.to_f
    num > 0 ? num.round : nil
  end

  def positive_float(value)
    return nil if value.nil?

    num = value.to_f
    num > 0 ? num.round(1) : nil
  end

  def run(openev_file: OPENEV_FILE, own_file: OWN_FILE, out_file: OUT_FILE, update: false, io: $stdout)
    update_openev(openev_file: openev_file) if update

    src = JSON.parse(File.read(openev_file))
    own_csv = File.exist?(own_file) ? File.read(own_file, encoding: "bom|utf-8") : nil
    result = build(src, own_csv: own_csv)
    out = result[:dataset]
    stats = result[:stats]
    warnings = result[:warnings]

    File.write(out_file, JSON.generate(out))

    io.puts "OpenEV: #{stats[:openev_raw]} Modelljahre (Stand #{out[:updated]})"
    io.puts "Eigene: #{stats[:neu]} neu, #{stats[:korrektur]} korrigiert, #{stats[:entfernen]} entfernt"
    io.puts "Gesamt: #{stats[:variants]} Fahrzeugvarianten -> #{out_file.sub("#{ROOT}/", '')}"
    unless warnings.empty?
      io.puts "\nHinweise:"
      warnings.each { |w| io.puts "  - #{w}" }
    end
    result
  end
end

EvDataPipeline.run(update: ARGV.include?("--update")) if __FILE__ == $PROGRAM_NAME
