# Add a disposable UI test only to the generated simulator project.
require 'xcodeproj'
project = Xcodeproj::Project.open('ios/App/App.xcodeproj')
app = project.targets.find { |t| t.name == 'App' }
ui = project.new_target(:ui_test_bundle, 'PhotoUITests', :ios, '15.0')
ui.add_dependency(app)
ui.build_configurations.each do |config|
  config.build_settings.merge!({
    'GENERATE_INFOPLIST_FILE' => 'YES',
    'TEST_TARGET_NAME' => app.name,
    'PRODUCT_NAME' => 'PhotoUITests',
    'PRODUCT_MODULE_NAME' => 'PhotoUITests',
    'CODE_SIGN_STYLE' => 'Automatic',
    'PRODUCT_BUNDLE_IDENTIFIER' => 'com.picfinder.ios.PhotoUITests',
    'TARGETED_DEVICE_FAMILY' => '1',
    'SWIFT_VERSION' => '5.0'
  })
end
source = project.main_group.new_file(File.expand_path('search-test/PhotoUITests.swift'))
ui.source_build_phase.add_file_reference(source)
project.save
scheme = Xcodeproj::XCScheme.new
scheme.add_build_target(app)
scheme.add_build_target(ui, false)
scheme.add_test_target(ui)
scheme.set_launch_target(app)
scheme.save_as(project.path, 'PhotoCheck', true)
