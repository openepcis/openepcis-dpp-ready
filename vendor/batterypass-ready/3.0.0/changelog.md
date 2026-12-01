# BatteryPass-Ready data model changelog v3.0.0

### The BatteryPass-Ready data model has been fundamentally restructured and adjusted to reflect recent publications by the European Commission, namely the "DPP Registry - Semantic Data Artefacts" v1.0.0. 

Given the ground up rebuild, previous versions of the BatteryPass-Ready data model are not compatible with this new version.

Therefore, this document represents a description of the new data model's structure and the validation criteria applied to it rather than a classic changelog. A classic changelog will be provided again with upcoming versions to reflect changes between this version and future ones.

## Files:

### The schemas are organised into two groups:
 
#### Core schemas: 

The schemas for electric vehicle (EV) batteries, light means of transport (LMT) batteries and industrial batteries reflect the data requirements as published by the European Commission in v1.0.0 of the "DPP Registry - Semantic Data Artefacts". Data that passes validation against these schemas should also pass validation against the corresponding official EU schemas.

#### Industrial battery subcategories: 

The Regulation distinguishes between stationary batteries and other industrial batteries. The two additional schemas make these sub-categories explicit by containing the specifically required data elements. It should be noted that these schemas also include unresolved exemptions that should be checked against the BatteryPass-Ready Data Attribute Longlist v3.0 (the affected data elements are marked as "conditional"). Data that passes validation against these schemas also passes validation against the official EU schema.

In light of the changes, the file structure has also changed. Version 3.0.0 of the BatteryPass-Ready data model encompasses five schema files:

    - EV_3.0.0.json
    - LMT_3.0.0.json

This schema file contains the minimum data element requirements for all industrial batteries as laid out in the EU schema files:

    - Industrial_registry_minimum_requirements_3.0.0.json

These schemas contain the sub-category specific data element requirements for stationary and other industrial batteries:

    - Industrial_stationary_specific_requirements_3.0.0.json
    - Industrial_other_specific_requirements_3.0.0.json

## Data elements:

The data elements included in the new version of this data model are the same as published in the "DPP Registry - Semantic Data Artefacts" version 1.0.0 ZIP-Archive JSON Schema files published by the European Commission on October 30 2026 which relate to the "Guidance Document: Digital Batteries Passport – data points by category" version 3.2 published by the European Commission on October 19 2026.

**The EU and BatteryPass-Ready schema files both allow additional properties.** Thus voluntary data elements can be included.

To better reflect JTC-24 standards, BatteryPass-Ready includes some further (optional) elements in its data model, that were ommitted by the European Commission's publications. These elements stem from the JTC-24 DPP header as published in harmonized standard EN 18223.

Therefore additional optional elements are:

    - dppSchemaVersion
    - facilityId
    - economicOperatorId

 These elements are marked as optional throughout all schema files, as it is our goal to provide schemas that allow valid schema validation results also against the published EU files, although EN 18223 lists some of the additional elements as mandatory.

Carbon footprint, due diligence and recycled content data is omitted by the commission files as it is not required from February 2027 on. Thus, these elements are not included in the BatteryPass-Ready v3.0.0 files as well. These data elements can be included, as additional properties are allowed (in accordance with EU schemas) but will not be validated.

## Data types:

`The 19 definitions fall into seven functional groups.`


| `No.` | `Definition`                               | `Group`                               | `Type`                          | `Properties` | `Used by root properties` |
| ----- | ------------------------------------------ | ------------------------------------- | ------------------------------- | ------------ | ------------------------- |
| `1`   | `unitValueAmpere`                          | `Unit value types`                    | `Object`                        | `2`          | `3`                       |
| `2`   | `unitValueGramKilogram`                    | `Unit value types`                    | `Object`                        | `2`          | `1`                       |
| `3`   | `unitValueOhm`                             | `Unit value types`                    | `Object`                        | `2`          | `3`                       |
| `4`   | `unitValuePercent`                         | `Unit value types`                    | `Object`                        | `2`          | `10`                      |
| `5`   | `unitValueReciprocalHour`                  | `Unit value types`                    | `Object`                        | `2`          | `2`                       |
| `6`   | `unitValueWatt`                            | `Unit value types`                    | `Object`                        | `2`          | `3`                       |
| `7`   | `valueRange`                               | `Values with ranges`                  | `Object`                        | `4`          | `0`                       |
| `8`   | `unitValueWithRangeWatt`                   | `Values with ranges`                  | `Object`                        | `3`          | `1`                       |
| `9`   | `unitValueWithRangeVoltage`                | `Values with ranges`                  | `Object`                        | `3`          | `3`                       |
| `10`  | `bin`                                      | `Histograms`                          | `Object`                        | `3`          | `0`                       |
| `11`  | `histogram`                                | `Histograms`                          | `Object`                        | `3`          | `2`                       |
| `12`  | `multiLanguage`                            | `Multi-language text`                 | `Map`                           | `—`          | `4`                       |
| `13`  | `batteryIdentificationType`                | `Identification and manufacturer`     | `Object with conditional rules` | `5`          | `1`                       |
| `14`  | `manufacturerIdentificationType`           | `Identification and manufacturer`     | `Object with conditional rules` | `3`          | `1`                       |
| `15`  | `manufacturerContactDetailsType`           | `Identification and manufacturer`     | `Object with conditional rules` | `2`          | `1`                       |
| `16`  | `manufacturingPlaceType`                   | `Identification and manufacturer`     | `Object with conditional rules` | `3`          | `1`                       |
| `17`  | `relatedResource`                          | `Related resources`                   | `Object`                        | `4`          | `5`                       |
| `18`  | `wasteBatteryPreventionManagementInfoType` | `End-of-life and storage information` | `Object`                        | `10`         | `1`                       |
| `19`  | `notInUseTemperatureRangeType`             | `End-of-life and storage information` | `Object`                        | `2`          | `1`                       |


## `3. Dependencies Between Definitions`

`Arrows point from a definition to the definitions it uses. Definitions not shown here are used only by root properties.`

```mermaid
graph LR
  histogram --> bin
  unitValueWithRangeWatt --> valueRange
  unitValueWithRangeVoltage --> valueRange
  notInUseTemperatureRangeType --> valueRange
  notInUseTemperatureRangeType --> multiLanguage
  wasteBatteryPreventionManagementInfoType --> multiLanguage
```

## `4. Detailed Description of Definitions`

`Each definition is listed with its purpose, the root properties and definitions that use it, its properties with their constraints, and any conditional rules. In the tables, "Required" refers to the definition's own required list; conditional rules are listed beneath each table.`

### `4.1 Unit value types`

`Single-unit measurement objects. Each holds a numeric value and a unit restricted to one or two permitted units.`

#### `4.1.1 unitValueAmpere`

`Purpose. Electric charge quantity, used for capacity values.`

`Used by. root properties: remainingCapacity, ratedCapacity, batteryCapacity`


| `Property` | `Type`   | `Required` | `Constraints`                         |
| ---------- | -------- | ---------- | ------------------------------------- |
| `value`    | `Number` | `Yes`      | `—`                                   |
| `unit`     | `String` | `Yes`      | `One of: ampereHour, milliampereHour` |


`Rules`

- `No properties beyond those listed are allowed.`

#### `4.1.2 unitValueGramKilogram`

`Purpose. Mass, used for the battery weight.`

`Used by. root properties: batteryWeight`


| `Property` | `Type`   | `Required` | `Constraints`            |
| ---------- | -------- | ---------- | ------------------------ |
| `value`    | `Number` | `Yes`      | `—`                      |
| `unit`     | `String` | `Yes`      | `One of: gram, kilogram` |


`Rules`

- `No properties beyond those listed are allowed.`

#### `4.1.3 unitValueOhm`

`Purpose. Electrical resistance.`

`Used by. root properties: internalResistance, internalPackResistance, internalCellResistance`


| `Property` | `Type`   | `Required` | `Constraints` |
| ---------- | -------- | ---------- | ------------- |
| `value`    | `Number` | `Yes`      | `—`           |
| `unit`     | `String` | `Yes`      | `Must be ohm` |


`Rules`

- `No properties beyond those listed are allowed.`

#### `4.1.4 unitValuePercent`

`Purpose. Dimensionless ratio expressed as a percentage, used for efficiency, fade, state-of-charge and share values.`

`Used by. root properties: stateOfCertifiedEnergy, internalResistanceIncrease, powerFade, capacityFade, roundTripEfficiencyAtHalfCycleLife, initialRoundTripEnergyEfficiency, capacityExhaustionThreshold, roundTripEnergyEfficiencyFade, roundTripEnergyEfficiency, renewableContentShare`


| `Property` | `Type`   | `Required` | `Constraints`     |
| ---------- | -------- | ---------- | ----------------- |
| `value`    | `Number` | `Yes`      | `—`               |
| `unit`     | `String` | `Yes`      | `Must be percent` |


`Rules`

- `No properties beyond those listed are allowed.`

#### `4.1.5 unitValueReciprocalHour`

`Purpose. Rate expressed in reciprocal hours (1/h), used for charge and discharge C-rates.`

`Used by. root properties: cycleLifeChargeCRate, cycleLifeDischargeCRate`


| `Property` | `Type`   | `Required` | `Constraints`            |
| ---------- | -------- | ---------- | ------------------------ |
| `value`    | `Number` | `Yes`      | `—`                      |
| `unit`     | `String` | `Yes`      | `Must be reciprocalHour` |


`Rules`

- `No properties beyond those listed are allowed.`

#### `4.1.6 unitValueWatt`

`Purpose. Power, used for power capability values.`

`Used by. root properties: remainingPowerCapability, powerCapability, originalPowerCapability`


| `Property` | `Type`   | `Required` | `Constraints`  |
| ---------- | -------- | ---------- | -------------- |
| `value`    | `Number` | `Yes`      | `—`            |
| `unit`     | `String` | `Yes`      | `Must be watt` |


`Rules`

- `No properties beyond those listed are allowed.`

### `4.2 Values with ranges`

`Measurements that carry a range and the characteristic the range applies to.`

#### `4.2.1 valueRange`

`Purpose. Numeric range with lower and upper bounds, a unit, and the observed characteristic (as a URI) to which the range applies.`

`Used by. definitions: notInUseTemperatureRangeType, unitValueWithRangeWatt, unitValueWithRangeVoltage`


| `Property`               | `Type`   | `Required` | `Constraints`                            |
| ------------------------ | -------- | ---------- | ---------------------------------------- |
| `unit`                   | `String` | `Yes`      | `degreeCelsius`                          |
| `upperBound`             | `Number` | `Yes`      | `—`                                      |
| `lowerBound`             | `Number` | `Yes`      | `—`                                      |
| `observedCharacteristic` | `String` | `Yes`      | `Must be a URI`                          |


`Rules`

- `No properties beyond those listed are allowed.`

#### `4.2.2 unitValueWithRangeWatt`

`Purpose. Measured value with a unit from the shared unit list and an optional range.`

`Used by. root properties: powerLimit`


| `Property`   | `Type`                | `Required` | `Constraints`                            |
| ------------ | --------------------- | ---------- | ---------------------------------------- |
| `valueRange` | `Object (valueRange)` | `No`       | `—`                                      |
| `value`      | `Number`              | `Yes`      | `—`                                      |
| `unit`       | `String`              | `Yes`      | `watt`                                   |


`Rules`

- `No properties beyond those listed are allowed.`

#### `4.2.3 unitValueWithRangeVoltage`

`Purpose. Measured value with a unit from the shared unit list and a required range; the name indicates voltage use.`

`Used by. root properties: maximumVoltage, nominalVoltage, minimalVoltage`


| `Property`   | `Type`                | `Required` | `Constraints`                            |
| ------------ | --------------------- | ---------- | ---------------------------------------- |
| `valueRange` | `Object (valueRange)` | `Yes`      | `—`                                      |
| `value`      | `Number`              | `Yes`      | `—`                                      |
| `unit`       | `String`              | `Yes`      | `volt`                                   |


`Rules`

- `No properties beyond those listed are allowed.`

### `4.3 Histograms`

`Binned distributions of a measured quantity.`

#### `4.3.1 bin`

`Purpose. A single histogram bin: lower and upper bound of the range and the non-negative value assigned to it.`

`Used by. definitions: histogram`


| `Property`   | `Type`   | `Required` | `Constraints` |
| ------------ | -------- | ---------- | ------------- |
| `lowerBound` | `Number` | `Yes`      | `—`           |
| `upperBound` | `Number` | `Yes`      | `—`           |
| `binValue`   | `Number` | `Yes`      | `Minimum 0`   |


`Rules`

- `Additional properties are not restricted by the schema.`

#### `4.3.2 histogram`

`Purpose. Binned distribution of a measured quantity, with declared units for the bin range and the bin values.`

`Used by. root properties: stateOfChargeHistogram, environmentalConditionHistogramSet`


| `Property`     | `Type`         | `Required` | `Constraints`                            |
| -------------- | -------------- | ---------- | ---------------------------------------- |
| `binRangeUnit` | `String`       | `Yes`      | `One of the 11 shared units (Section 5)` |
| `binValueUnit` | `String`       | `Yes`      | `One of the 11 shared units (Section 5)` |
| `bin`          | `Array of bin` | `Yes`      | `1 to 20 items`                          |


`Rules`

- `Additional properties are not restricted by the schema.`

### `4.4 Multi-language text`

`Free text in one or more language variants.`

#### `4.4.1 multiLanguage`

`Purpose. Text in one or more language variants. Keys are language tags in the form xx-XX; values hold the text.`

`Used by. root properties: cycleLifeReferenceTest, negativeEvents, detailedComposition, extinguishingAgent; definitions: notInUseTemperatureRangeType, wasteBatteryPreventionManagementInfoType`

`This definition is a map. Its keys and values are constrained as follows:`

`Rules`

- `At least 1 entry is required.`
- `Keys must follow the language-tag pattern ^[A-Za-z]{2}-[A-Za-z]{2}$ (for example en-GB).`

### `4.5 Identification and manufacturer`

`Identity of the battery and its manufacturer, including place of manufacture.`

#### `4.5.1 batteryIdentificationType`

`Purpose. Identifies an individual battery through at least one of several identifier combinations.`

`Used by. root properties: batteryIdentification`


| `Property`                   | `Type`   | `Required` | `Constraints` |
| ---------------------------- | -------- | ---------- | ------------- |
| `otherIdentificationElement` | `String` | `No`       | `Non-empty`   |
| `productNumber`              | `String` | `No`       | `Non-empty`   |
| `serialNumber`               | `String` | `No`       | `Non-empty`   |
| `batchNumber`                | `String` | `No`       | `Non-empty`   |
| `modelIdentifier`            | `String` | `No`       | `Non-empty`   |


`Rules`

- `At least one of the following sets must be present: (1) modelIdentifier and batchNumber; (2) serialNumber; (3) productNumber; (4) otherIdentificationElement.`
- `If modelIdentifier is present, batchNumber must also be present.`
- `If batchNumber is present, modelIdentifier must also be present.`
- `No properties beyond those listed are allowed.`

#### `4.5.2 manufacturerIdentificationType`

`Purpose. Name of the manufacturer as legal name, trade name and/or trademark; at least one is required.`

`Used by. root properties: manufacturerIdentification`


| `Property`              | `Type`   | `Required` | `Constraints` |
| ----------------------- | -------- | ---------- | ------------- |
| `manufacturerName`      | `String` | `No`       | `Non-empty`   |
| `manufacturerTradeName` | `String` | `No`       | `Non-empty`   |
| `manufacturerTrademark` | `String` | `No`       | `Non-empty`   |


`Rules`

- `At least one of the following sets must be present: (1) manufacturerName; (2) manufacturerTradeName; (3) manufacturerTrademark.`
- `No properties beyond those listed are allowed.`

#### `4.5.3 manufacturerContactDetailsType`

`Purpose. Contact details of the manufacturer: a website and/or an email address; at least one is required.`

`Used by. root properties: manufacturerContactDetails`


| `Property`            | `Type`   | `Required` | `Constraints`              |
| --------------------- | -------- | ---------- | -------------------------- |
| `manufacturerWebsite` | `String` | `No`       | `Non-empty; Must be a URI` |
| `manufacturerEmail`   | `String` | `No`       | `Non-empty; Must be a URI` |


`Rules`

- `At least one of the following sets must be present: (1) manufacturerWebsite; (2) manufacturerEmail.`
- `No properties beyond those listed are allowed.`
- `The EU publications do not specify further constraints for the email format. It is defined as a simple URI. A example@example.com value thus fails validation, i.e., a "mailto:" prefix is required before the email address.`

#### `4.5.4 manufacturingPlaceType`

`Purpose. Place of manufacture: a three-letter country code plus a city or region (at least one).`

`Used by. root properties: manufacturingPlace`


| `Property`             | `Type`   | `Required` | `Constraints`                   |
| ---------------------- | -------- | ---------- | ------------------------------- |
| `manufacturingCountry` | `String` | `Yes`      | `Non-empty; Pattern ^[A-Z]{3}$` |
| `manufacturingRegion`  | `String` | `No`       | `Non-empty`                     |
| `manufacturingCity`    | `String` | `No`       | `Non-empty`                     |


`Rules`

- `At least one of the following sets must be present: (1) manufacturingCity; (2) manufacturingRegion.`
- `No properties beyond those listed are allowed.`

### `4.6 Related resources`

`References to external documents such as test reports and declarations.`

#### `4.6.1 relatedResource`

`Purpose. Reference to an external document, such as a test report or declaration of conformity.`

`Used by. root properties: complianceTestReportResults, safetyMeasures, dismantlingInformation, sparePartReplacementDetails, euDeclarationOfConformity`


| `Property`      | `Type`   | `Required` | `Constraints`                       |
| --------------- | -------- | ---------- | ----------------------------------- |
| `language`      | `String` | `No`       | `Pattern ^[A-Za-z]{2}-[A-Za-z]{2}$` |
| `resourceTitle` | `String` | `No`       | `—`                                 |
| `url`           | `String` | `Yes`      | `Must be a URI`                     |
| `contentType`   | `String` | `Yes`      | `—`                                 |


`Rules`

- `No properties beyond those listed are allowed.`

### `4.7 End-of-life and storage information`

`Information for waste handling and for storage outside operation.`

#### `4.7.1 wasteBatteryPreventionManagementInfoType`

`Purpose. End-of-life information in ten multi-language fields: substance impacts, label meaning, safety instructions, treatment and preparation facilities, collection points and end-user roles. All ten fields are required.`

`Used by. root properties: wasteBatteryPreventionManagementInfo`


| `Property`                            | `Type`                   | `Required` | `Constraints` |
| ------------------------------------- | ------------------------ | ---------- | ------------- |
| `batterySubstancesImpact`             | `Object (multiLanguage)` | `Yes`      | `—`           |
| `batteryLabelSymbolMeaning`           | `Object (multiLanguage)` | `Yes`      | `—`           |
| `wasteBatterySafetyInstructions`      | `Object (multiLanguage)` | `Yes`      | `—`           |
| `wasteBatteryTreatmentFacilities`     | `Object (multiLanguage)` | `Yes`      | `—`           |
| `preparationForRepurposingFacilities` | `Object (multiLanguage)` | `Yes`      | `—`           |
| `preparationForReuseFacilities`       | `Object (multiLanguage)` | `Yes`      | `—`           |
| `takeBackCollectionPoints`            | `Object (multiLanguage)` | `Yes`      | `—`           |
| `separateCollectionPoints`            | `Object (multiLanguage)` | `Yes`      | `—`           |
| `endUserRoleInSeparateCollection`     | `Object (multiLanguage)` | `Yes`      | `—`           |
| `endUserRoleInWastePrevention`        | `Object (multiLanguage)` | `Yes`      | `—`           |


`Rules`

- `No properties beyond those listed are allowed.`

#### `4.7.2 notInUseTemperatureRangeType`

`Purpose. Temperature range for storage when the battery is not in use, with the multi-language description of the test and the measured value range.`

`Used by. root properties: notInUseTemperatureRange`


| `Property`                     | `Type`                   | `Required` | `Constraints` |
| ------------------------------ | ------------------------ | ---------- | ------------- |
| `notInUseTemperatureRangeTest` | `Object (multiLanguage)` | `Yes`      | `—`           |
| `valueRange`                   | `Object (valueRange)`    | `Yes`      | `—`           |


`Rules`

- `No properties beyond those listed are allowed.`

## `5. Shared Unit Vocabulary`

`Four properties in two definitions (histogram, valueRange) use the same list of eleven permitted units. Each value is a full identifier with the base https://repository.product-passport.ec.europa.eu/core/vocabs/measurement-unit#; this table shows the fragment after the #.`


| `Unit`            | `Quantity`                   |
| ----------------- | ---------------------------- |
| `ampereHour`      | `Electric charge (capacity)` |
| `degreeCelsius`   | `Temperature`                |
| `gram`            | `Mass`                       |
| `hour`            | `Time`                       |
| `kilogram`        | `Mass`                       |
| `milliampereHour` | `Electric charge (capacity)` |
| `ohm`             | `Electrical resistance`      |
| `percent`         | `Ratio`                      |
| `reciprocalHour`  | `Rate (1/h, C-rate)`         |
| `volt`            | `Voltage`                    |
| `watt`            | `Power`                      |


`Single-unit definitions use a narrower subset: unitValueAmpere accepts ampereHour and milliampereHour; unitValueGramKilogram accepts gram and kilogram; unitValueOhm, unitValuePercent, unitValueReciprocalHour, unitValueWithRangeVoltage, unitValueRangeWatt and unitValueWatt accept one unit each.`