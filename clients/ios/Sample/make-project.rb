# Writes VetClinic.xcodeproj: the sample app with the local GrndwrkFeedback package, and its UI tests.
# Needs the xcodeproj gem (it comes with CocoaPods): ruby make-project.rb
require 'xcodeproj'
here = __dir__
path = File.join(here, 'VetClinic.xcodeproj')
project = Xcodeproj::Project.new(path)

app = project.new_target(:application, 'VetClinic', :ios, '16.0')
group = project.main_group.new_group('VetClinic', 'VetClinic')
app.add_file_references([group.new_file('VetClinicApp.swift')])
group.new_file('Info.plist')

tests = project.new_target(:ui_test_bundle, 'VetClinicUITests', :ios, '16.0')
tgroup = project.main_group.new_group('VetClinicUITests', 'VetClinicUITests')
tests.add_file_references([tgroup.new_file('VetClinicUITests.swift')])
tests.add_dependency(app)

app.build_configurations.each do |c|
  s = c.build_settings
  s['PRODUCT_BUNDLE_IDENTIFIER'] = 'dev.grndwrk.VetClinic'
  s['PRODUCT_NAME'] = 'VetClinic'
  s['INFOPLIST_FILE'] = 'VetClinic/Info.plist'
  s['SWIFT_VERSION'] = '5.0'
  s['TARGETED_DEVICE_FAMILY'] = '1,2'
  s['CODE_SIGN_STYLE'] = 'Automatic'
  s['CODE_SIGN_IDENTITY'] = '-'
  s['GENERATE_INFOPLIST_FILE'] = 'NO'
end
tests.build_configurations.each do |c|
  s = c.build_settings
  s['PRODUCT_BUNDLE_IDENTIFIER'] = 'dev.grndwrk.VetClinicUITests'
  s['TEST_TARGET_NAME'] = 'VetClinic'
  s['SWIFT_VERSION'] = '5.0'
  s['GENERATE_INFOPLIST_FILE'] = 'YES'
  s['CODE_SIGN_STYLE'] = 'Automatic'
  s['CODE_SIGN_IDENTITY'] = '-'
end

# The package from this checkout, linked to the app.
ref = project.new(Xcodeproj::Project::Object::XCLocalSwiftPackageReference)
ref.relative_path = '../GrndwrkFeedback'
project.root_object.package_references << ref
dep = project.new(Xcodeproj::Project::Object::XCSwiftPackageProductDependency)
dep.product_name = 'GrndwrkFeedback'
dep.package = ref
app.package_product_dependencies << dep
bf = project.new(Xcodeproj::Project::Object::PBXBuildFile)
bf.product_ref = dep
app.frameworks_build_phase.files << bf

project.save
scheme = Xcodeproj::XCScheme.new
scheme.configure_with_targets(app, tests)
scheme.save_as(path, 'VetClinic', true)
puts path
